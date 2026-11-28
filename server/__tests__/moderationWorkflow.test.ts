import { generateKeyPairSync, createSign, type KeyObject } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterVerifiedEvidence } from '../../shared/domain/scoreCalculator.ts';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import { ConflictError, ValidationError } from '../domain/errors.ts';
import { MockAiAnalyzer } from '../infrastructure/ai/mockAiAnalyzer.ts';
import { CognitoJwtVerifier } from '../infrastructure/auth/cognitoJwtVerifier.ts';
import { createModerationHandler } from '../infrastructure/aws/moderationHandler.ts';
import { createApp } from '../infrastructure/http/app.ts';
import { ConsoleJsonLogger } from '../infrastructure/logging/logger.ts';
import { DynamoDBRepository } from '../infrastructure/persistence/dynamoDbRepository.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';

function createSignedJwt(
  privateKey: KeyObject,
  payload: Record<string, unknown>,
  kid = 'mod-key-1',
): string {
  const headerSeg = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString(
    'base64url',
  );
  const payloadSeg = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${headerSeg}.${payloadSeg}`);
  signer.end();
  const sigSeg = signer.sign(privateKey).toString('base64url');
  return `${headerSeg}.${payloadSeg}.${sigSeg}`;
}

describe('Human evidence verification workflow', () => {
  const servers: Server[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) {
        rmSync(d, { recursive: true, force: true });
      }
    }
  });

  it('enforces Cognito JWT + moderators group server-side and prevents ordinary users from changing status', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'mod-key-1' };
    const issuer = 'https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_test';
    const clientId = 'client-123';
    const nowSec = Math.floor(Date.now() / 1000);

    const jwtVerifier = new CognitoJwtVerifier({
      issuer,
      clientId,
      fetchImpl: async () =>
        new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    const store = new LocalJsonStore(null);
    const logger = new ConsoleJsonLogger(() => {});
    const handler = createApp({
      companyService: new CompanyService(store, store),
      evidenceService: new EvidenceService(store, store),
      authMode: 'cognito',
      jwtVerifier,
      logger,
    });
    const server = createServer((req, res) => void handler(req, res));
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const userToken = createSignedJwt(privateKey, {
      iss: issuer,
      client_id: clientId,
      token_use: 'access',
      sub: 'user-ordinary-1',
      'cognito:groups': ['contributors'],
      exp: nowSec + 3600,
    });

    const modToken = createSignedJwt(privateKey, {
      iss: issuer,
      client_id: clientId,
      token_use: 'access',
      sub: 'mod-alice-1',
      'cognito:groups': ['moderators'],
      exp: nowSec + 3600,
    });

    // 1. Unauthenticated moderation request -> 401
    const unauthQueue = await fetch(`${baseUrl}/api/v1/moderation/evidence`);
    expect(unauthQueue.status).toBe(401);

    // 2. Ordinary user submits evidence (even attempting to spoof verificationStatus: 'verified') -> forced to 'pending'
    const submitRes = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'independent_report',
        polarity: 'negative',
        sourceUrl: 'https://example.com/audit-report',
        description: 'Unexpected overage billing occurred during traffic burst.',
        verificationStatus: 'verified',
      }),
    });
    expect(submitRes.status).toBe(201);
    const submitBody = (await submitRes.json()) as {
      data: { id: string; verificationStatus: string; provenance: string };
    };
    expect(submitBody.data.verificationStatus).toBe('pending');
    expect(submitBody.data.provenance).toBe('user_submitted');

    // 3. Ordinary user cannot access moderation queue or decide -> 403 FORBIDDEN
    const userQueue = await fetch(`${baseUrl}/api/v1/moderation/evidence`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(userQueue.status).toBe(403);

    const userDecision = await fetch(
      `${baseUrl}/api/v1/moderation/evidence/comp-cloudpulse/${submitBody.data.id}/decision`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    expect(userDecision.status).toBe(403);

    // 4. Moderator views pending queue -> sees the submission
    const modQueue = await fetch(`${baseUrl}/api/v1/moderation/evidence`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    expect(modQueue.status).toBe(200);
    const modQueueBody = (await modQueue.json()) as { count: number; data: Array<{ id: string }> };
    expect(modQueueBody.count).toBe(1);
    expect(modQueueBody.data[0].id).toBe(submitBody.data.id);
  });

  it('tracks approval, rejection, score inclusion/exclusion, audit history, and persistence across restarts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trulense-mod-'));
    tempDirs.push(dir);
    const storeFile = join(dir, 'store.json');

    const store1 = new LocalJsonStore(storeFile);
    const companySvc1 = new CompanyService(store1, store1);
    const evidenceSvc1 = new EvidenceService(store1, store1);

    const beforeScore = await companySvc1.getCompanyScore('comp-cloudpulse');
    const initialSampleSize = beforeScore.evidenceSampleSize;

    // Submit two pending evidence records
    const ev1 = await evidenceSvc1.submitEvidence({
      companyId: 'comp-cloudpulse',
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      description: 'First pending submission waiting for human moderator review.',
    });
    const ev2 = await evidenceSvc1.submitEvidence({
      companyId: 'comp-cloudpulse',
      category: 'support',
      evidenceType: 'customer_experience',
      polarity: 'positive',
      description: 'Second pending submission that will be rejected by moderator.',
    });

    expect(ev1.verificationStatus).toBe('pending');
    expect(ev2.verificationStatus).toBe('pending');

    // Pending submissions must NOT increase evidenceSampleSize or count as verified
    const scoreWhilePending = await companySvc1.getCompanyScore('comp-cloudpulse');
    expect(scoreWhilePending.evidenceSampleSize).toBe(initialSampleSize);
    expect(filterVerifiedEvidence([ev1, ev2])).toHaveLength(0);

    // Rejection requires a valid reason
    await expect(
      evidenceSvc1.moderateEvidence({
        companyId: 'comp-cloudpulse',
        evidenceId: ev2.id,
        action: 'reject',
        reason: 'no',
        moderatorSub: 'mod-bob',
      }),
    ).rejects.toThrow(ValidationError);

    // Reject ev2 -> status 'rejected', sampleSize unchanged
    const rejected = await evidenceSvc1.moderateEvidence({
      companyId: 'comp-cloudpulse',
      evidenceId: ev2.id,
      action: 'reject',
      reason: 'Insufficient verifiable detail in report.',
      moderatorSub: 'mod-bob',
    });
    expect(rejected.verificationStatus).toBe('rejected');
    expect(rejected.provenance).toBe('user_submitted');
    expect(rejected.moderationDecision?.moderatorSub).toBe('mod-bob');
    expect(rejected.moderationDecision?.reason).toBe('Insufficient verifiable detail in report.');
    expect(rejected.moderationHistory).toHaveLength(1);

    const scoreAfterReject = await companySvc1.getCompanyScore('comp-cloudpulse');
    expect(scoreAfterReject.evidenceSampleSize).toBe(initialSampleSize);

    // Approve ev1 -> status 'verified', sampleSize increments by +1
    const approved = await evidenceSvc1.moderateEvidence({
      companyId: 'comp-cloudpulse',
      evidenceId: ev1.id,
      action: 'approve',
      reason: 'Invoice screenshot verified.',
      moderatorSub: 'mod-alice',
    });
    expect(approved.verificationStatus).toBe('verified');
    expect(approved.moderationHistory).toHaveLength(1);
    expect(filterVerifiedEvidence([approved, rejected])).toEqual([approved]);

    const scoreAfterApprove = await companySvc1.getCompanyScore('comp-cloudpulse');
    expect(scoreAfterApprove.evidenceSampleSize).toBe(initialSampleSize + 1);

    // Duplicate / conflicting decision on already-decided record -> ConflictError
    await expect(
      evidenceSvc1.moderateEvidence({
        companyId: 'comp-cloudpulse',
        evidenceId: ev1.id,
        action: 'reject',
        reason: 'Conflicting second decision attempt.',
        moderatorSub: 'mod-charlie',
      }),
    ).rejects.toThrow(ConflictError);

    // Restart persistence check: reload from disk
    const store2 = new LocalJsonStore(storeFile);
    const companySvc2 = new CompanyService(store2, store2);
    const persistedScore = await companySvc2.getCompanyScore('comp-cloudpulse');
    expect(persistedScore.evidenceSampleSize).toBe(initialSampleSize + 1);

    const persistedEvidence = await companySvc2.getCompanyEvidence('comp-cloudpulse');
    const reloadedEv1 = persistedEvidence.find((e) => e.id === ev1.id);
    const reloadedEv2 = persistedEvidence.find((e) => e.id === ev2.id);
    expect(reloadedEv1?.verificationStatus).toBe('verified');
    // Public GET /evidence must strip internal moderator audit metadata and exclude rejected records
    expect(reloadedEv1?.moderationDecision).toBeUndefined();
    expect(reloadedEv1?.moderationHistory).toBeUndefined();
    expect(reloadedEv2).toBeUndefined();

    // Direct store read still preserves the full rejection audit history
    const rawStored = await store2.listByCompanyId('comp-cloudpulse');
    const rawRejected = rawStored.find((e) => e.id === ev2.id);
    expect(rawRejected?.verificationStatus).toBe('rejected');
    expect(rawRejected?.moderationDecision?.reason).toBe('Insufficient verifiable detail in report.');
  });

  it('prevents concurrent moderation race conditions in DynamoDBRepository via conditional TransactWrite', async () => {
    const send = vi
      .fn()
      // 1st call: Query finds pending item
      .mockResolvedValueOnce({
        Items: [
          {
            PK: 'COMPANY#comp-cloudpulse',
            SK: 'EVIDENCE#2026-11-28T10:00:00.000Z#ev-race-1',
            id: 'ev-race-1',
            companyId: 'comp-cloudpulse',
            category: 'pricing',
            evidenceType: 'customer_experience',
            polarity: 'negative',
            title: 'Race test',
            description: 'Concurrent moderation test description.',
            sourceUrl: null,
            sourcePlatform: 'Community Submission (Local)',
            publishedOrSubmittedAt: '2026-11-28T10:00:00.000Z',
            provenance: 'user_submitted',
            verificationStatus: 'pending',
            piiRedacted: false,
          },
        ],
      })
      // 2nd call: TransactWrite fails because another moderator updated verificationStatus first
      .mockRejectedValueOnce(
        Object.assign(new Error('Transaction cancelled'), {
          name: 'TransactionCanceledException',
          CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
        }),
      );

    const repo = new DynamoDBRepository({ tableName: 'trulense-core-dev', docClient: { send } });

    await expect(
      repo.applyModerationDecision({
        companyId: 'comp-cloudpulse',
        evidenceId: 'ev-race-1',
        incrementSampleSize: true,
        decision: {
          action: 'approve',
          moderatorSub: 'mod-race-2',
          decidedAt: '2026-11-28T10:05:00.000Z',
          reason: null,
          previousStatus: 'pending',
          newStatus: 'verified',
        },
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('enforces moderators group in AWS Lambda moderationHandler', async () => {
    const store = new LocalJsonStore(null);
    const logger = new ConsoleJsonLogger(() => {});
    const handler = createModerationHandler(new EvidenceService(store, store), logger);

    const noSub = await handler({
      rawPath: '/api/v1/moderation/evidence',
      requestContext: { http: { method: 'GET' } },
    });
    expect(noSub.statusCode).toBe(401);

    const nonMod = await handler({
      rawPath: '/api/v1/moderation/evidence',
      requestContext: {
        http: { method: 'GET' },
        authorizer: { jwt: { claims: { sub: 'user-1', 'cognito:groups': '[contributors]' } } },
      },
    });
    expect(nonMod.statusCode).toBe(403);

    const modOk = await handler({
      rawPath: '/api/v1/moderation/evidence',
      requestContext: {
        http: { method: 'GET' },
        authorizer: { jwt: { claims: { sub: 'mod-1', 'cognito:groups': '[moderators]' } } },
      },
    });
    expect(modOk.statusCode).toBe(200);
  });

  it('invalidates AI analysis cache when pending evidence is approved to verified', async () => {
    const store = new LocalJsonStore(null);
    const analyzer = new MockAiAnalyzer();
    const companySvc = new CompanyService(store, store, analyzer);
    const evidenceSvc = new EvidenceService(store, store);

    const submitted = await evidenceSvc.submitEvidence({
      companyId: 'comp-cloudpulse',
      category: 'pricing',
      evidenceType: 'independent_report',
      polarity: 'negative',
      sourceUrl: 'https://example.com/cache-test',
      description: 'Cache invalidation test submission for billing overage.',
    });

    // While pending: excluded from AI analysis
    const analysisWhilePending = await companySvc.getCompanyAnalysis('comp-cloudpulse');
    expect(analysisWhilePending.evidenceCount).toBe(4);
    const hashBefore = analysisWhilePending.analysis?.inputHash;
    expect(hashBefore).toBeTruthy();

    // After moderator approval: included in AI analysis with a new inputHash (not stale cache)
    await evidenceSvc.moderateEvidence({
      companyId: 'comp-cloudpulse',
      evidenceId: submitted.id,
      action: 'approve',
      moderatorSub: 'mod-cache-tester',
    });

    const analysisAfterApprove = await companySvc.getCompanyAnalysis('comp-cloudpulse');
    expect(analysisAfterApprove.evidenceCount).toBe(5);
    expect(analysisAfterApprove.analysis?.cached).toBe(false);
    expect(analysisAfterApprove.analysis?.inputHash).not.toBe(hashBefore);
  });
});
