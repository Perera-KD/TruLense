import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { DEMO_COMPANIES } from '../../../shared/data/demoCompanies.ts';
import type { DemoCompany, EvidenceRecord } from '../../../shared/domain/types.ts';
import {
  buildCompanyPk,
  buildEvidenceSk,
  DynamoDBRepository,
  type DynamoDbDocumentSender,
} from './dynamoDbRepository.ts';

export interface SeedDemoResult {
  seededCompanies: number;
  skippedCompanies: number;
  seededEvidence: number;
  skippedEvidence: number;
}

function isConditionalCheckFailed(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'ConditionalCheckFailedException'
  );
}

async function putIfAbsent(
  docClient: DynamoDbDocumentSender,
  tableName: string,
  item: Record<string, unknown>,
): Promise<boolean> {
  try {
    await docClient.send(
      new PutCommand({
        TableName: tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );
    return true;
  } catch (error) {
    if (isConditionalCheckFailed(error)) {
      return false;
    }
    throw error;
  }
}

/**
 * Repeatable, idempotent seeder for TruLenseCoreTable.
 * Uses `ConditionExpression: attribute_not_exists(PK)` so existing companies,
 * user-generated evidence, and incremented evidenceSampleSize counters are never overwritten.
 */
export async function seedDemoCompanies(
  docClient: DynamoDbDocumentSender,
  tableName: string,
  companies: readonly DemoCompany[] = DEMO_COMPANIES,
): Promise<SeedDemoResult> {
  const result: SeedDemoResult = {
    seededCompanies: 0,
    skippedCompanies: 0,
    seededEvidence: 0,
    skippedEvidence: 0,
  };

  for (const company of companies) {
    const [metadataItem, slugItem] = DynamoDBRepository.toCompanyItems(company);
    const insertedCompany = await putIfAbsent(
      docClient,
      tableName,
      metadataItem as unknown as Record<string, unknown>,
    );

    if (insertedCompany) {
      result.seededCompanies += 1;
    } else {
      result.skippedCompanies += 1;
    }

    await putIfAbsent(docClient, tableName, slugItem as unknown as Record<string, unknown>);

    for (const insight of company.insights) {
      const evidenceRecord: EvidenceRecord = {
        id: insight.id,
        companyId: company.id,
        category: insight.linkedClaimCategory,
        evidenceType: 'customer_experience',
        polarity: insight.polarity,
        title: insight.theme,
        description: insight.quote,
        sourceUrl: null,
        sourcePlatform: insight.sourcePlatform,
        publishedOrSubmittedAt: insight.dateLabel,
        provenance: 'demo_seed',
        verificationStatus: 'demo_sample',
        piiRedacted: false,
      };

      const evidenceItem = {
        ...evidenceRecord,
        PK: buildCompanyPk(company.id),
        SK: buildEvidenceSk(insight.dateLabel, insight.id),
        entityType: 'EVIDENCE',
      };

      const insertedEvidence = await putIfAbsent(docClient, tableName, evidenceItem);
      if (insertedEvidence) {
        result.seededEvidence += 1;
      } else {
        result.skippedEvidence += 1;
      }
    }
  }

  return result;
}
