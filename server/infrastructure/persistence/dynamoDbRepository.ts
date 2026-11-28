import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {
  DemoCompany,
  EvidenceRecord,
  VerificationStatus,
} from '../../../shared/domain/types.ts';
import { ConflictError, NotFoundError } from '../../domain/errors.ts';
import type {
  CompanyRepository,
  EvidenceRepository,
  ModerationDecisionParams,
} from '../../domain/repositories.ts';

export const GSI1_NAME = 'GSI1';
export const COMPANIES_GSI1_PK = 'COMPANIES';

export interface DynamoDbDocumentSender {
  send(command: unknown): Promise<unknown>;
}

export interface DynamoDBRepositoryOptions {
  tableName: string;
  region?: string;
  docClient?: DynamoDbDocumentSender;
}

interface DynamoCompanyItem extends DemoCompany {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
  entityType: 'COMPANY';
}

interface DynamoSlugLookupItem {
  PK: string;
  SK: string;
  entityType: 'COMPANY_SLUG';
  companyId: string;
}

interface DynamoEvidenceItem extends EvidenceRecord {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  entityType: 'EVIDENCE';
}

interface DynamoEvidenceHashItem {
  PK: string;
  SK: string;
  entityType: 'EVIDENCE_HASH';
  evidenceId: string;
  evidenceSk: string;
  companyId: string;
  contentHash: string;
  createdAt: string;
}

export function buildCompanyPk(companyId: string): string {
  return `COMPANY#${companyId}`;
}

export function buildCompanyMetadataSk(): string {
  return 'METADATA';
}

export function buildSlugPk(slug: string): string {
  return `SLUG#${slug}`;
}

const MONTH_ABBREVIATIONS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function normalizeSortTimestamp(publishedOrSubmittedAt: string): string {
  const trimmed = publishedOrSubmittedAt.trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    return trimmed;
  }
  const monthYearMatch = trimmed.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (monthYearMatch) {
    const monthIndex = MONTH_ABBREVIATIONS[monthYearMatch[1].toLowerCase()];
    const year = Number(monthYearMatch[2]);
    if (monthIndex !== undefined && Number.isInteger(year)) {
      return new Date(Date.UTC(year, monthIndex, 1)).toISOString();
    }
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString();
  }
  return trimmed;
}

export function buildEvidenceSk(publishedOrSubmittedAt: string, evidenceId: string): string {
  return `EVIDENCE#${normalizeSortTimestamp(publishedOrSubmittedAt)}#${evidenceId}`;
}

export function buildEvidenceHashSk(contentHash: string): string {
  return `HASH#${contentHash}`;
}

export function buildModerationGsi1Pk(status: VerificationStatus): string {
  return `MODERATION#${status}`;
}

const DYNAMO_KEY_FIELDS = new Set(['PK', 'SK', 'GSI1PK', 'GSI1SK', 'entityType']);

function stripDynamoKeys<T>(item: Record<string, unknown>): T {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    if (!DYNAMO_KEY_FIELDS.has(key)) {
      clean[key] = value;
    }
  }
  return clean as T;
}

function isErrorWithName(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === name;
}

function getTransactionCancellationReasons(error: unknown): Array<{ Code?: string }> | null {
  if (!isErrorWithName(error, 'TransactionCanceledException')) {
    return null;
  }
  const reasons = (error as { CancellationReasons?: Array<{ Code?: string }> }).CancellationReasons;
  return Array.isArray(reasons) ? reasons : [];
}

function isTransactionConditionalFailure(error: unknown): boolean {
  const reasons = getTransactionCancellationReasons(error);
  if (!reasons) {
    return false;
  }
  if (reasons.length > 0) {
    return reasons.some((reason) => reason.Code === 'ConditionalCheckFailed');
  }
  const message = (error as { message?: string }).message ?? '';
  return message.includes('ConditionalCheckFailed');
}

export function createDynamoDbDocClient(region?: string): DynamoDBDocumentClient {
  const client = new DynamoDBClient(region ? { region } : {});
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

/**
 * Single-table DynamoDB repository implementing CompanyRepository and EvidenceRepository.
 *
 * Key design (TruLenseCoreTable):
 * - Company profile:     PK = COMPANY#<companyId>, SK = METADATA, GSI1PK = COMPANIES, GSI1SK = COMPANY#<companyId>
 * - Company slug index:  PK = SLUG#<slug>,         SK = METADATA
 * - Evidence record:     PK = COMPANY#<companyId>, SK = EVIDENCE#<publishedOrSubmittedAt>#<evidenceId>
 * - Content-hash lock:   PK = COMPANY#<companyId>, SK = HASH#<contentHash>
 *
 * All access patterns use GetItem, Query, UpdateItem, PutItem, or TransactWriteItems (zero table scans).
 */
export class DynamoDBRepository implements CompanyRepository, EvidenceRepository {
  private readonly tableName: string;
  private readonly docClient: DynamoDbDocumentSender;

  constructor(options: DynamoDBRepositoryOptions) {
    const tableName = options.tableName.trim();
    if (!tableName) {
      throw new Error('DynamoDBRepository requires a non-empty tableName.');
    }
    this.tableName = tableName;

    if (options.docClient) {
      this.docClient = options.docClient;
    } else {
      this.docClient = createDynamoDbDocClient(options.region);
    }
  }

  /**
   * Builds DynamoDB items (metadata + slug lookup) for seeding a DemoCompany record.
   */
  static toCompanyItems(company: DemoCompany): [DynamoCompanyItem, DynamoSlugLookupItem] {
    const pk = buildCompanyPk(company.id);
    const metadataItem: DynamoCompanyItem = {
      ...structuredClone(company),
      PK: pk,
      SK: buildCompanyMetadataSk(),
      GSI1PK: COMPANIES_GSI1_PK,
      GSI1SK: pk,
      entityType: 'COMPANY',
    };
    const slugItem: DynamoSlugLookupItem = {
      PK: buildSlugPk(company.slug),
      SK: buildCompanyMetadataSk(),
      entityType: 'COMPANY_SLUG',
      companyId: company.id,
    };
    return [metadataItem, slugItem];
  }

  async list(searchQuery?: string): Promise<DemoCompany[]> {
    const companies: DemoCompany[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = (await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: GSI1_NAME,
          KeyConditionExpression: 'GSI1PK = :gsi1pk',
          ExpressionAttributeValues: {
            ':gsi1pk': COMPANIES_GSI1_PK,
          },
          ExclusiveStartKey: exclusiveStartKey,
        }),
      )) as {
        Items?: Array<Record<string, unknown>>;
        LastEvaluatedKey?: Record<string, unknown>;
      };

      for (const item of result.Items ?? []) {
        companies.push(stripDynamoKeys<DemoCompany>(item));
      }
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);

    const trimmed = searchQuery?.trim().toLowerCase() ?? '';
    if (!trimmed) {
      return companies;
    }

    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmed) ||
        c.industry.toLowerCase().includes(trimmed) ||
        c.tagline.toLowerCase().includes(trimmed),
    );
  }

  async findById(companyId: string): Promise<DemoCompany | null> {
    const trimmed = companyId.trim();
    if (!trimmed) {
      return null;
    }

    const direct = (await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: buildCompanyPk(trimmed),
          SK: buildCompanyMetadataSk(),
        },
      }),
    )) as { Item?: Record<string, unknown> };

    if (direct.Item) {
      return stripDynamoKeys<DemoCompany>(direct.Item);
    }

    // Support lookup by company slug without scanning the table
    const slugLookup = (await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: buildSlugPk(trimmed),
          SK: buildCompanyMetadataSk(),
        },
      }),
    )) as { Item?: { companyId?: string } };

    const resolvedCompanyId = slugLookup.Item?.companyId;
    if (!resolvedCompanyId) {
      return null;
    }

    const byResolvedId = (await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: buildCompanyPk(resolvedCompanyId),
          SK: buildCompanyMetadataSk(),
        },
      }),
    )) as { Item?: Record<string, unknown> };

    return byResolvedId.Item ? stripDynamoKeys<DemoCompany>(byResolvedId.Item) : null;
  }

  async incrementEvidenceSampleSize(companyId: string): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: {
            PK: buildCompanyPk(companyId),
            SK: buildCompanyMetadataSk(),
          },
          UpdateExpression: 'ADD evidenceSampleSize :inc',
          ConditionExpression: 'attribute_exists(PK)',
          ExpressionAttributeValues: {
            ':inc': 1,
          },
        }),
      );
    } catch (error) {
      if (isErrorWithName(error, 'ConditionalCheckFailedException')) {
        throw new NotFoundError(`Company "${companyId}" was not found.`);
      }
      throw error;
    }
  }

  async listByCompanyId(companyId: string): Promise<EvidenceRecord[]> {
    const records: EvidenceRecord[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = (await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
          ExpressionAttributeValues: {
            ':pk': buildCompanyPk(companyId),
            ':skPrefix': 'EVIDENCE#',
          },
          ScanIndexForward: false,
          ExclusiveStartKey: exclusiveStartKey,
        }),
      )) as {
        Items?: Array<Record<string, unknown>>;
        LastEvaluatedKey?: Record<string, unknown>;
      };

      for (const item of result.Items ?? []) {
        records.push(stripDynamoKeys<EvidenceRecord>(item));
      }
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return records;
  }

  async findByContentHash(
    companyId: string,
    contentHash: string,
  ): Promise<EvidenceRecord | null> {
    const pk = buildCompanyPk(companyId);
    const hashResult = (await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: pk,
          SK: buildEvidenceHashSk(contentHash),
        },
      }),
    )) as { Item?: { evidenceSk?: string } };

    const evidenceSk = hashResult.Item?.evidenceSk;
    if (!evidenceSk) {
      return null;
    }

    const evidenceResult = (await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: pk,
          SK: evidenceSk,
        },
      }),
    )) as { Item?: Record<string, unknown> };

    return evidenceResult.Item ? stripDynamoKeys<EvidenceRecord>(evidenceResult.Item) : null;
  }

  async save(record: EvidenceRecord): Promise<EvidenceRecord> {
    const pk = buildCompanyPk(record.companyId);
    const evidenceSk = buildEvidenceSk(record.publishedOrSubmittedAt, record.id);

    const evidenceItem: DynamoEvidenceItem = {
      ...structuredClone(record),
      PK: pk,
      SK: evidenceSk,
      GSI1PK: buildModerationGsi1Pk(record.verificationStatus),
      GSI1SK: evidenceSk,
      entityType: 'EVIDENCE',
    };

    if (record.contentHash) {
      const hashItem: DynamoEvidenceHashItem = {
        PK: pk,
        SK: buildEvidenceHashSk(record.contentHash),
        entityType: 'EVIDENCE_HASH',
        evidenceId: record.id,
        evidenceSk,
        companyId: record.companyId,
        contentHash: record.contentHash,
        createdAt: record.publishedOrSubmittedAt,
      };

      try {
        await this.docClient.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Put: {
                  TableName: this.tableName,
                  Item: hashItem,
                  ConditionExpression: 'attribute_not_exists(PK)',
                },
              },
              {
                Put: {
                  TableName: this.tableName,
                  Item: evidenceItem,
                  ConditionExpression: 'attribute_not_exists(PK)',
                },
              },
            ],
          }),
        );
      } catch (error) {
        if (isTransactionConditionalFailure(error)) {
          throw new ConflictError(
            'Duplicate evidence submission: an identical record already exists for this company and category.',
          );
        }
        throw error;
      }

      return structuredClone(record);
    }

    try {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: evidenceItem,
          ConditionExpression: 'attribute_not_exists(PK)',
        }),
      );
    } catch (error) {
      if (isErrorWithName(error, 'ConditionalCheckFailedException')) {
        throw new ConflictError(
          'Duplicate evidence submission: an identical record already exists for this company and category.',
        );
      }
      throw error;
    }

    return structuredClone(record);
  }

  /**
   * Atomically persists the evidence item, its content-hash deduplication lock,
   * and increments the parent company's evidenceSampleSize in a single DynamoDB transaction.
   */
  async saveAndIncrementSampleSize(record: EvidenceRecord): Promise<EvidenceRecord> {
    const pk = buildCompanyPk(record.companyId);
    const evidenceSk = buildEvidenceSk(record.publishedOrSubmittedAt, record.id);

    const evidenceItem: DynamoEvidenceItem = {
      ...structuredClone(record),
      PK: pk,
      SK: evidenceSk,
      GSI1PK: buildModerationGsi1Pk(record.verificationStatus),
      GSI1SK: evidenceSk,
      entityType: 'EVIDENCE',
    };

    const transactItems: Array<Record<string, unknown>> = [];

    if (record.contentHash) {
      const hashItem: DynamoEvidenceHashItem = {
        PK: pk,
        SK: buildEvidenceHashSk(record.contentHash),
        entityType: 'EVIDENCE_HASH',
        evidenceId: record.id,
        evidenceSk,
        companyId: record.companyId,
        contentHash: record.contentHash,
        createdAt: record.publishedOrSubmittedAt,
      };
      transactItems.push({
        Put: {
          TableName: this.tableName,
          Item: hashItem,
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      });
    }

    transactItems.push({
      Put: {
        TableName: this.tableName,
        Item: evidenceItem,
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    });

    const companyUpdateIndex = transactItems.length;
    transactItems.push({
      Update: {
        TableName: this.tableName,
        Key: {
          PK: pk,
          SK: buildCompanyMetadataSk(),
        },
        UpdateExpression: 'ADD evidenceSampleSize :inc',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeValues: {
          ':inc': 1,
        },
      },
    });

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: transactItems as NonNullable<
            ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']
          >,
        }),
      );
    } catch (error) {
      const reasons = getTransactionCancellationReasons(error);
      if (reasons) {
        const companyFailed = reasons[companyUpdateIndex]?.Code === 'ConditionalCheckFailed';
        const duplicateFailed = reasons
          .slice(0, companyUpdateIndex)
          .some((r) => r.Code === 'ConditionalCheckFailed');

        if (duplicateFailed) {
          throw new ConflictError(
            'Duplicate evidence submission: an identical record already exists for this company and category.',
          );
        }
        if (companyFailed) {
          throw new NotFoundError(`Company "${record.companyId}" was not found.`);
        }
        if (isTransactionConditionalFailure(error)) {
          throw new ConflictError(
            'Duplicate evidence submission: an identical record already exists for this company and category.',
          );
        }
      }
      throw error;
    }

    return structuredClone(record);
  }

  async listByVerificationStatus(status: VerificationStatus): Promise<EvidenceRecord[]> {
    const items: EvidenceRecord[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = (await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: GSI1_NAME,
          KeyConditionExpression: 'GSI1PK = :gsi1pk',
          ExpressionAttributeValues: {
            ':gsi1pk': buildModerationGsi1Pk(status),
          },
          ScanIndexForward: false,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      )) as {
        Items?: Array<Record<string, unknown>>;
        LastEvaluatedKey?: Record<string, unknown>;
      };

      for (const item of result.Items ?? []) {
        items.push(stripDynamoKeys<EvidenceRecord>(item));
      }
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return items;
  }

  async applyModerationDecision(params: ModerationDecisionParams): Promise<EvidenceRecord> {
    const pk = buildCompanyPk(params.companyId);
    let rawItem: Record<string, unknown> | undefined;
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const queryResult = (await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          FilterExpression: 'id = :eid',
          ExpressionAttributeValues: {
            ':pk': pk,
            ':prefix': 'EVIDENCE#',
            ':eid': params.evidenceId,
          },
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      )) as {
        Items?: Array<Record<string, unknown>>;
        LastEvaluatedKey?: Record<string, unknown>;
      };

      rawItem = queryResult.Items?.[0];
      exclusiveStartKey = queryResult.LastEvaluatedKey;
    } while (!rawItem && exclusiveStartKey);
    if (!rawItem || typeof rawItem.SK !== 'string') {
      throw new NotFoundError(
        `Evidence "${params.evidenceId}" for company "${params.companyId}" was not found.`,
      );
    }

    const currentRecord = stripDynamoKeys<EvidenceRecord>(rawItem);
    if (currentRecord.verificationStatus !== 'pending') {
      throw new ConflictError(
        `Evidence "${params.evidenceId}" has already been moderated (current status: ${currentRecord.verificationStatus}).`,
        'MODERATION_CONFLICT',
      );
    }

    const nextHistory = [
      ...(Array.isArray(currentRecord.moderationHistory) ? currentRecord.moderationHistory : []),
      structuredClone(params.decision),
    ];

    const transactItems: Array<Record<string, unknown>> = [
      {
        Update: {
          TableName: this.tableName,
          Key: {
            PK: pk,
            SK: rawItem.SK,
          },
          UpdateExpression:
            'SET verificationStatus = :newStatus, GSI1PK = :newGsi1Pk, moderationDecision = :decision, moderationHistory = :history',
          ConditionExpression: 'attribute_exists(PK) AND verificationStatus = :pendingStatus',
          ExpressionAttributeValues: {
            ':newStatus': params.decision.newStatus,
            ':newGsi1Pk': buildModerationGsi1Pk(params.decision.newStatus),
            ':decision': structuredClone(params.decision),
            ':history': nextHistory,
            ':pendingStatus': 'pending',
          },
        },
      },
    ];

    if (params.incrementSampleSize) {
      transactItems.push({
        Update: {
          TableName: this.tableName,
          Key: {
            PK: pk,
            SK: buildCompanyMetadataSk(),
          },
          UpdateExpression: 'ADD evidenceSampleSize :inc',
          ConditionExpression: 'attribute_exists(PK)',
          ExpressionAttributeValues: {
            ':inc': 1,
          },
        },
      });
    }

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: transactItems as NonNullable<
            ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']
          >,
        }),
      );
    } catch (error) {
      if (isTransactionConditionalFailure(error)) {
        throw new ConflictError(
          `Evidence "${params.evidenceId}" has already been moderated or is no longer pending.`,
          'MODERATION_CONFLICT',
        );
      }
      throw error;
    }

    return {
      ...currentRecord,
      verificationStatus: params.decision.newStatus,
      moderationDecision: structuredClone(params.decision),
      moderationHistory: nextHistory,
    };
  }
}
