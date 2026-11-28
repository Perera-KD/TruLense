// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_COMPANIES } from '../../shared/data/demoCompanies.ts';
import type { EvidenceRecord } from '../../shared/domain/types.ts';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import type { AIAnalysisResult, AIAnalyzer } from '../domain/aiAnalyzer.ts';
import { AppError, ConflictError, NotFoundError } from '../domain/errors.ts';
import { MockAiAnalyzer } from '../infrastructure/ai/mockAiAnalyzer.ts';
import { createReadHandler } from '../infrastructure/aws/readHandler.ts';
import { createApp } from '../infrastructure/http/app.ts';
import { ConsoleJsonLogger } from '../infrastructure/logging/logger.ts';
import {
  LocalJsonStore,
  LocalStorePersistenceError,
} from '../infrastructure/persistence/localJsonStore.ts';

describe('CompanyService AI analysis integration', () => {
  const silentLogger = new ConsoleJsonLogger(() => {});

  it('returns validated analysis via injected MockAiAnalyzer without altering deterministic score', async () => {
    const store = new LocalJsonStore(null);
    const analyzer = new MockAiAnalyzer();
    const service = new CompanyService(store, store, analyzer);

    const scoreBefore = await service.getCompanyScore('comp-cloudpulse');
    const result = await service.getCompanyAnalysis('comp-cloudpulse');
    const scoreAfter = await service.getCompanyScore('comp-cloudpulse');

    expect(result.status).toBe('available');
    expect(result.evidenceCount).toBeGreaterThan(0);
    expect(result.analysis).not.toBeNull();
    expect(result.analysis?.provider).toBe('mock-local');
    expect(result.analysis?.uncertaintyNotes.length).toBeGreaterThan(0);
    expect(scoreAfter).toEqual(scoreBefore);
  });

  it('distinguishes unavailable analyzer from empty evidence', async () => {
    const store = new LocalJsonStore(null);

    const noAnalyzerService = new CompanyService(store, store);
    const unavailable = await noAnalyzerService.getCompanyAnalysis('comp-cloudpulse');
    expect(unavailable.status).toBe('unavailable');
    expect(unavailable.analysis).toBeNull();

    const emptyEvidenceRepo = {
      listByCompanyId: vi.fn().mockResolvedValue([]),
      listByVerificationStatus: vi.fn().mockResolvedValue([]),
      findByContentHash: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
      applyModerationDecision: vi.fn(),
    };
    const emptyService = new CompanyService(store, emptyEvidenceRepo, new MockAiAnalyzer());
    const empty = await emptyService.getCompanyAnalysis('comp-cloudpulse');
    expect(empty.status).toBe('empty');
    expect(empty.evidenceCount).toBe(0);
    expect(empty.analysis).toBeNull();
  });

  it('rejects AI output containing numeric score fields and filters hallucinated evidence IDs', async () => {
    const store = new LocalJsonStore(null);

    const smuggledScoreAnalyzer: AIAnalyzer = {
      async analyzeCompany(input) {
        return {
          provider: 'test',
          modelId: 'test',
          promptVersion: 'v1',
          companyId: input.companyId,
          summaryNote: 'Summary',
          positiveThemes: [],
          negativeThemes: [],
          uncertaintyNotes: [],
          claimAssessments: [],
          injectionFlagged: false,
          gapScore: 99,
        } as unknown as AIAnalysisResult;
      },
    };

    const rejectingService = new CompanyService(store, store, smuggledScoreAnalyzer);
    await expect(rejectingService.getCompanyAnalysis('comp-cloudpulse')).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_ANALYSIS_INVALID',
    });

    const hallucinatingAnalyzer: AIAnalyzer = {
      async analyzeCompany(input) {
        const realEvidenceId = input.evidence[0].id;
        return {
          provider: 'test',
          modelId: 'test',
          promptVersion: 'v1',
          companyId: input.companyId,
          summaryNote: 'Summary',
          positiveThemes: ['Support'],
          negativeThemes: [],
          uncertaintyNotes: ['Test note'],
          claimAssessments: [
            {
              claimId: input.claims[0].id,
              alignment: 'fulfilled',
              evidenceStrength: 'medium',
              supportingEvidenceIds: [realEvidenceId, 'invented-ev-999'],
              contradictingEvidenceIds: ['hallucinated-id'],
              rationale: 'Grounded check',
            },
          ],
          injectionFlagged: false,
        };
      },
    };

    const filteringService = new CompanyService(store, store, hallucinatingAnalyzer);
    const filtered = await filteringService.getCompanyAnalysis('comp-cloudpulse');
    expect(filtered.analysis?.claimAssessments[0].supportingEvidenceIds).toEqual([
      (await store.listByCompanyId('comp-cloudpulse'))[0].id,
    ]);
    expect(filtered.analysis?.claimAssessments[0].contradictingEvidenceIds).toEqual([]);
  });

  it('isolates AI provider failures so profile, evidence, and score remain accessible, and returns 404 for unknown companies', async () => {
    const store = new LocalJsonStore(null);
    const failingAnalyzer: AIAnalyzer = {
      async analyzeCompany() {
        throw new Error('Sensitive internal prompt stack trace');
      },
    };
    const service = new CompanyService(store, store, failingAnalyzer);

    await expect(service.getCompanyAnalysis('unknown-co')).rejects.toBeInstanceOf(NotFoundError);

    try {
      await service.getCompanyAnalysis('comp-cloudpulse');
      expect.fail('Expected AI failure to throw AppError');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(503);
      expect((err as AppError).message).not.toContain('Sensitive internal prompt');
    }

    const profile = await service.getCompanyProfile('comp-cloudpulse');
    const score = await service.getCompanyScore('comp-cloudpulse');
    expect(profile.id).toBe('comp-cloudpulse');
    expect(score.score.gapScore).toBeGreaterThanOrEqual(0);
  });

  it('serves GET /api/v1/companies/:companyId/analysis in both HTTP app and Lambda readHandler', async () => {
    const store = new LocalJsonStore(null);
    const companyService = new CompanyService(store, store, new MockAiAnalyzer());

    const readHandler = createReadHandler(companyService, silentLogger);
    const lambdaRes = await readHandler({
      rawPath: '/api/v1/companies/comp-cloudpulse/analysis',
      requestContext: { http: { method: 'GET' } },
    });
    expect(lambdaRes.statusCode).toBe(200);
    const lambdaBody = JSON.parse(lambdaRes.body) as { data: { status: string; analysis: { provider: string } } };
    expect(lambdaBody.data.status).toBe('available');
    expect(lambdaBody.data.analysis.provider).toBe('mock-local');

    const appHandler = createApp({
      companyService,
      evidenceService: new EvidenceService(store, store),
      logger: silentLogger,
    });
    const server: Server = createServer((req, res) => {
      void appHandler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
      const okRes = await fetch(`http://127.0.0.1:${addr.port}/api/v1/companies/comp-cloudpulse/analysis`);
      expect(okRes.status).toBe(200);

      const notFoundRes = await fetch(`http://127.0.0.1:${addr.port}/api/v1/companies/missing/analysis`);
      expect(notFoundRes.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('LocalJsonStore persistence hardening', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function createTempFilePath(filename = 'store.json'): string {
    const dir = mkdtempSync(join(tmpdir(), 'trulense-store-'));
    tempDirs.push(dir);
    return join(dir, 'nested', filename);
  }

  it('persists submitted evidence and moderator-verified sample size across restarts and leaves no .tmp files', async () => {
    const filePath = createTempFilePath();
    const store1 = new LocalJsonStore(filePath);
    const evidenceService = new EvidenceService(store1, store1);

    const beforeCount = (await store1.findById('comp-cloudpulse'))!.evidenceSampleSize;
    const submitted = await evidenceService.submitEvidence({
      companyId: 'comp-cloudpulse',
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      description: 'Persistent billing discrepancy test record across store restarts.',
    });

    // Pending submission must not increment sample size until verified
    expect((await store1.findById('comp-cloudpulse'))?.evidenceSampleSize).toBe(beforeCount);

    await evidenceService.moderateEvidence({
      companyId: 'comp-cloudpulse',
      evidenceId: submitted.id,
      action: 'approve',
      moderatorSub: 'mod-persistence-test',
    });

    const store2 = new LocalJsonStore(filePath);
    const afterCompany = await store2.findById('comp-cloudpulse');
    const evidenceList = await store2.listByCompanyId('comp-cloudpulse');

    expect(afterCompany?.evidenceSampleSize).toBe(beforeCount + 1);
    expect(evidenceList.some((e) => e.description.includes('Persistent billing discrepancy'))).toBe(
      true,
    );

    const files = readdirSync(join(filePath, '..'));
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
  });

  it('rejects duplicate content hashes directly in save() and supports filePath = null in memory', async () => {
    const store = new LocalJsonStore(null);
    const record: EvidenceRecord = {
      id: 'ev-dup-1',
      companyId: DEMO_COMPANIES[0].id,
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      title: 'Duplicate check',
      description: 'Duplicate check description with enough length for testing.',
      sourceUrl: null,
      sourcePlatform: 'Local',
      publishedOrSubmittedAt: new Date().toISOString(),
      provenance: 'user_submitted',
      verificationStatus: 'unverified',
      piiRedacted: false,
      contentHash: 'same-hash-123',
    };

    await store.save(record);
    await expect(store.save({ ...record, id: 'ev-dup-2' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws LocalStorePersistenceError on corrupted or invalid-schema JSON without overwriting existing data', () => {
    const filePath = createTempFilePath();
    mkdirSync(join(filePath, '..'), { recursive: true });
    writeFileSync(filePath, '{ not valid json', 'utf8');

    expect(() => new LocalJsonStore(filePath)).toThrow(LocalStorePersistenceError);
    expect(readFileSync(filePath, 'utf8')).toBe('{ not valid json');

    writeFileSync(filePath, JSON.stringify({ companies: 'bad' }), 'utf8');
    expect(() => new LocalJsonStore(filePath)).toThrow(LocalStorePersistenceError);
  });
});
