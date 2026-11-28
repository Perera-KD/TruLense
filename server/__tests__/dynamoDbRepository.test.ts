import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { describe, expect, it, vi } from 'vitest';
import { DEMO_COMPANIES } from '../../shared/data/demoCompanies.ts';
import type { EvidenceRecord } from '../../shared/domain/types.ts';
import { ConflictError, NotFoundError } from '../domain/errors.ts';
import { ConfigurationError, loadLambdaConfig } from '../infrastructure/config/envConfig.ts';
import {
  buildEvidenceSk,
  COMPANIES_GSI1_PK,
  DynamoDBRepository,
  GSI1_NAME,
  normalizeSortTimestamp,
  type DynamoDbDocumentSender,
} from '../infrastructure/persistence/dynamoDbRepository.ts';
import { seedDemoCompanies } from '../infrastructure/persistence/seedDemoCompanies.ts';

function createEvidence(overrides: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'ev-123',
    companyId: 'comp-cloudpulse',
    category: 'pricing',
    evidenceType: 'customer_experience',
    polarity: 'negative',
    title: 'Unexpected overage billing',
    description: 'Unexpected overage billing appeared after the first billing cycle.',
    sourceUrl: null,
    sourcePlatform: 'Community Submission',
    publishedOrSubmittedAt: '2026-11-28T07:00:00.000Z',
    provenance: 'user_submitted',
    verificationStatus: 'unverified',
    piiRedacted: false,
    contentHash: 'hash-abc-123',
    ...overrides,
  };
}

describe('DynamoDBRepository', () => {
  it('throws if tableName is empty', () => {
    expect(() => new DynamoDBRepository({ tableName: '   ' })).toThrow(
      'DynamoDBRepository requires a non-empty tableName.',
    );
  });

  it('lists companies via GSI1 with pagination and search filtering (no table scan)', async () => {
    const [cloudPulseItem] = DynamoDBRepository.toCompanyItems(DEMO_COMPANIES[0]);
    const [swiftPayItem] = DynamoDBRepository.toCompanyItems(DEMO_COMPANIES[1]);

    const send = vi
      .fn()
      .mockResolvedValueOnce({
        Items: [cloudPulseItem],
        LastEvaluatedKey: { PK: cloudPulseItem.PK, SK: cloudPulseItem.SK },
      })
      .mockResolvedValueOnce({
        Items: [swiftPayItem],
      });

    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send } satisfies DynamoDbDocumentSender,
    });

    const all = await repo.list();
    expect(all).toHaveLength(2);
    expect(all[0]).not.toHaveProperty('PK');
    expect(all[0]).not.toHaveProperty('GSI1PK');

    const firstCommand = send.mock.calls[0][0] as QueryCommand;
    expect(firstCommand).toBeInstanceOf(QueryCommand);
    expect(firstCommand.input.IndexName).toBe(GSI1_NAME);
    expect(firstCommand.input.ExpressionAttributeValues).toEqual({
      ':gsi1pk': COMPANIES_GSI1_PK,
    });

    send.mockClear();
    send.mockResolvedValueOnce({ Items: [cloudPulseItem, swiftPayItem] });
    const filtered = await repo.list(DEMO_COMPANIES[1].name);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe(DEMO_COMPANIES[1].id);
  });

  it('finds a company by direct ID, falls back to slug lookup, and returns null when missing', async () => {
    const [cloudPulseItem] = DynamoDBRepository.toCompanyItems(DEMO_COMPANIES[0]);
    const send = vi.fn();
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    // Direct ID hit
    send.mockResolvedValueOnce({ Item: cloudPulseItem });
    const direct = await repo.findById(DEMO_COMPANIES[0].id);
    expect(direct?.id).toBe(DEMO_COMPANIES[0].id);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetCommand);

    // Slug fallback hit
    send.mockReset();
    send
      .mockResolvedValueOnce({ Item: undefined })
      .mockResolvedValueOnce({ Item: { companyId: DEMO_COMPANIES[0].id } })
      .mockResolvedValueOnce({ Item: cloudPulseItem });
    const bySlug = await repo.findById(DEMO_COMPANIES[0].slug);
    expect(bySlug?.id).toBe(DEMO_COMPANIES[0].id);
    expect(send).toHaveBeenCalledTimes(3);

    // Missing record
    send.mockReset();
    send.mockResolvedValueOnce({ Item: undefined }).mockResolvedValueOnce({ Item: undefined });
    const missing = await repo.findById('non-existent');
    expect(missing).toBeNull();
  });

  it('increments evidenceSampleSize conditionally and maps missing company to NotFoundError', async () => {
    const send = vi.fn().mockResolvedValueOnce({});
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    await repo.incrementEvidenceSampleSize('comp-cloudpulse');
    const cmd = send.mock.calls[0][0] as UpdateCommand;
    expect(cmd).toBeInstanceOf(UpdateCommand);
    expect(cmd.input.ConditionExpression).toBe('attribute_exists(PK)');

    const condErr = Object.assign(new Error('Conditional check failed'), {
      name: 'ConditionalCheckFailedException',
    });
    send.mockRejectedValueOnce(condErr);
    await expect(repo.incrementEvidenceSampleSize('missing-co')).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const awsErr = Object.assign(new Error('Service unavailable'), {
      name: 'InternalServerError',
    });
    send.mockRejectedValueOnce(awsErr);
    await expect(repo.incrementEvidenceSampleSize('comp-cloudpulse')).rejects.toThrow(
      'Service unavailable',
    );
  });

  it('lists evidence by companyId in descending chronological order', async () => {
    const evidence = createEvidence();
    const send = vi.fn().mockResolvedValueOnce({
      Items: [{ ...evidence, PK: 'COMPANY#comp-cloudpulse', SK: 'EVIDENCE#2026#ev-123', entityType: 'EVIDENCE' }],
    });
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    const items = await repo.listByCompanyId('comp-cloudpulse');
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual(evidence);

    const cmd = send.mock.calls[0][0] as QueryCommand;
    expect(cmd).toBeInstanceOf(QueryCommand);
    expect(cmd.input.ScanIndexForward).toBe(false);
    expect(cmd.input.KeyConditionExpression).toBe('PK = :pk AND begins_with(SK, :skPrefix)');
  });

  it('finds existing evidence by contentHash and returns null when absent', async () => {
    const evidence = createEvidence();
    const send = vi.fn();
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    send.mockResolvedValueOnce({ Item: undefined });
    expect(await repo.findByContentHash('comp-cloudpulse', 'missing-hash')).toBeNull();

    send
      .mockResolvedValueOnce({
        Item: { evidenceSk: 'EVIDENCE#2026-11-28T07:00:00.000Z#ev-123' },
      })
      .mockResolvedValueOnce({
        Item: { ...evidence, PK: 'COMPANY#comp-cloudpulse', SK: 'EVIDENCE#2026-11-28T07:00:00.000Z#ev-123', entityType: 'EVIDENCE' },
      });

    const found = await repo.findByContentHash('comp-cloudpulse', 'hash-abc-123');
    expect(found).toEqual(evidence);
  });

  it('saves evidence atomically with TransactWriteCommand and maps duplicate conditional failures to ConflictError', async () => {
    const evidence = createEvidence();
    const send = vi.fn().mockResolvedValueOnce({});
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    const saved = await repo.save(evidence);
    expect(saved).toEqual(evidence);
    const txCmd = send.mock.calls[0][0] as TransactWriteCommand;
    expect(txCmd).toBeInstanceOf(TransactWriteCommand);
    expect(txCmd.input.TransactItems).toHaveLength(2);
    expect(txCmd.input.TransactItems?.[0].Put?.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(txCmd.input.TransactItems?.[1].Put?.ConditionExpression).toBe('attribute_not_exists(PK)');

    // Duplicate submission via TransactionCanceledException
    const txErr = Object.assign(new Error('Transaction cancelled'), {
      name: 'TransactionCanceledException',
      CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
    });
    send.mockRejectedValueOnce(txErr);
    await expect(repo.save(evidence)).rejects.toBeInstanceOf(ConflictError);

    // Unexpected AWS error is propagated
    const throttleErr = Object.assign(new Error('ProvisionedThroughputExceededException'), {
      name: 'ProvisionedThroughputExceededException',
    });
    send.mockRejectedValueOnce(throttleErr);
    await expect(repo.save(evidence)).rejects.toThrow('ProvisionedThroughputExceededException');
  });

  it('uses conditional PutCommand when contentHash is omitted', async () => {
    const evidence = createEvidence({ contentHash: undefined });
    const send = vi.fn().mockResolvedValueOnce({});
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    await repo.save(evidence);
    expect(send.mock.calls[0][0]).toBeInstanceOf(PutCommand);

    const condErr = Object.assign(new Error('Conditional check failed'), {
      name: 'ConditionalCheckFailedException',
    });
    send.mockRejectedValueOnce(condErr);
    await expect(repo.save(evidence)).rejects.toBeInstanceOf(ConflictError);
  });

  it('atomically saves evidence, hash lock, and increments sample size in one transaction', async () => {
    const evidence = createEvidence();
    const send = vi.fn().mockResolvedValueOnce({});
    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    await repo.saveAndIncrementSampleSize(evidence);
    const txCmd = send.mock.calls[0][0] as TransactWriteCommand;
    expect(txCmd).toBeInstanceOf(TransactWriteCommand);
    expect(txCmd.input.TransactItems).toHaveLength(3);
    expect(txCmd.input.TransactItems?.[2].Update?.ConditionExpression).toBe('attribute_exists(PK)');

    // Duplicate hash/evidence cancellation reason -> ConflictError (409)
    const dupErr = Object.assign(new Error('Transaction cancelled'), {
      name: 'TransactionCanceledException',
      CancellationReasons: [
        { Code: 'ConditionalCheckFailed' },
        { Code: 'None' },
        { Code: 'None' },
      ],
    });
    send.mockRejectedValueOnce(dupErr);
    await expect(repo.saveAndIncrementSampleSize(evidence)).rejects.toBeInstanceOf(ConflictError);

    // Missing company cancellation reason -> NotFoundError (404)
    const missingCoErr = Object.assign(new Error('Transaction cancelled'), {
      name: 'TransactionCanceledException',
      CancellationReasons: [
        { Code: 'None' },
        { Code: 'None' },
        { Code: 'ConditionalCheckFailed' },
      ],
    });
    send.mockRejectedValueOnce(missingCoErr);
    await expect(repo.saveAndIncrementSampleSize(evidence)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('normalizes month-year and ISO timestamps so evidence sort keys order chronologically', () => {
    expect(normalizeSortTimestamp('Oct 2026')).toMatch(/^2026-10-01T/);
    expect(normalizeSortTimestamp('2026-11-28T07:00:00.000Z')).toBe('2026-11-28T07:00:00.000Z');
    const octSk = buildEvidenceSk('Oct 2026', 'ev-1');
    const novIsoSk = buildEvidenceSk('2026-11-28T07:00:00.000Z', 'ev-2');
    expect(novIsoSk > octSk).toBe(true);
  });
});

describe('Idempotent demo-company seeder', () => {
  it('seeds all 5 demo companies and insights on first run, and skips existing items on repeat runs', async () => {
    const send = vi.fn().mockResolvedValue({});
    const summaryFirst = await seedDemoCompanies({ send }, 'trulense-core-dev');
    expect(summaryFirst.seededCompanies).toBe(5);
    expect(summaryFirst.skippedCompanies).toBe(0);
    expect(summaryFirst.seededEvidence).toBe(20);
    expect(summaryFirst.skippedEvidence).toBe(0);

    const condErr = Object.assign(new Error('Conditional check failed'), {
      name: 'ConditionalCheckFailedException',
    });
    const sendSkip = vi.fn().mockRejectedValue(condErr);
    const summaryRepeat = await seedDemoCompanies({ send: sendSkip }, 'trulense-core-dev');
    expect(summaryRepeat.seededCompanies).toBe(0);
    expect(summaryRepeat.skippedCompanies).toBe(5);
    expect(summaryRepeat.seededEvidence).toBe(0);
    expect(summaryRepeat.skippedEvidence).toBe(20);
  });
});

describe('Lambda environment configuration validation', () => {
  it('fails fast on missing TABLE_NAME or invalid ENVIRONMENT / AUTH_MODE', () => {
    expect(() => loadLambdaConfig({})).toThrow(ConfigurationError);
    expect(() => loadLambdaConfig({ TABLE_NAME: '   ' })).toThrow(ConfigurationError);
    expect(() =>
      loadLambdaConfig({ TABLE_NAME: 'trulense-core-dev', ENVIRONMENT: 'staging' }),
    ).toThrow(ConfigurationError);
    expect(() =>
      loadLambdaConfig({ TABLE_NAME: 'trulense-core-dev', AUTH_MODE: 'invalid' }),
    ).toThrow(ConfigurationError);
    expect(() =>
      loadLambdaConfig({
        TABLE_NAME: 'trulense-core-prod',
        ENVIRONMENT: 'prod',
        AUTH_MODE: 'local-demo',
      }),
    ).toThrow(ConfigurationError);
  });

  it('loads valid dev and prod Lambda configurations', () => {
    expect(
      loadLambdaConfig({
        TABLE_NAME: 'trulense-core-dev',
        ENVIRONMENT: 'dev',
        AUTH_MODE: 'cognito',
        AWS_REGION: 'us-east-1',
      }),
    ).toEqual({
      tableName: 'trulense-core-dev',
      environment: 'dev',
      authMode: 'cognito',
      awsRegion: 'us-east-1',
    });

    expect(
      loadLambdaConfig({
        TABLE_NAME: 'trulense-core-prod',
        ENVIRONMENT: 'prod',
        AUTH_MODE: 'cognito',
      }),
    ).toEqual({
      tableName: 'trulense-core-prod',
      environment: 'prod',
      authMode: 'cognito',
      awsRegion: undefined,
    });
  });
});
