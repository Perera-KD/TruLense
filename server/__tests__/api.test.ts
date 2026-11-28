import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import type { AuthMode } from '../infrastructure/auth/authMiddleware.ts';
import { createApp } from '../infrastructure/http/app.ts';
import { ConsoleJsonLogger } from '../infrastructure/logging/logger.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';

async function startTestServer(authMode: AuthMode = 'local-demo'): Promise<{
  server: Server;
  baseUrl: string;
  logs: string[];
}> {
  const logs: string[] = [];
  const logger = new ConsoleJsonLogger((line) => {
    logs.push(line);
  });
  const store = new LocalJsonStore(null);
  const handler = createApp({
    companyService: new CompanyService(store, store),
    evidenceService: new EvidenceService(store, store),
    allowedOrigin: 'http://localhost:5173',
    authMode,
    logger,
  });

  const server = createServer((req, res) => {
    void handler(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test server');
  }
  return { server, baseUrl: `http://127.0.0.1:${addr.port}`, logs };
}

describe('trulense REST API v1', () => {
  const servers: Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  it('lists and searches companies and sets security headers', async () => {
    const { server, baseUrl } = await startTestServer();
    servers.push(server);

    const listRes = await fetch(`${baseUrl}/api/v1/companies`);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(listRes.headers.get('x-frame-options')).toBe('DENY');
    const listBody = (await listRes.json()) as { count: number; data: Array<{ id: string }> };
    expect(listBody.count).toBe(5);
    expect(listBody.data.some((c) => c.id === 'comp-trulense')).toBe(true);

    const searchRes = await fetch(`${baseUrl}/api/v1/companies?q=SwiftPay`);
    const searchBody = (await searchRes.json()) as { count: number; data: Array<{ id: string }> };
    expect(searchBody.count).toBe(1);
    expect(searchBody.data[0].id).toBe('comp-swiftpay');
  });

  it('returns company profile, evidence, and deterministic score', async () => {
    const { server, baseUrl } = await startTestServer();
    servers.push(server);

    const profileRes = await fetch(`${baseUrl}/api/v1/companies/comp-cloudpulse`);
    expect(profileRes.status).toBe(200);

    const scoreRes = await fetch(`${baseUrl}/api/v1/companies/comp-cloudpulse/score`);
    expect(scoreRes.status).toBe(200);
    const scoreBody = (await scoreRes.json()) as {
      data: { score: { gapScore: number; algorithmVersion: string }; categoryBreakdown: unknown[] };
    };
    expect(scoreBody.data.score.gapScore).toBeGreaterThanOrEqual(0);
    expect(scoreBody.data.score.algorithmVersion).toBe('v1.0.0-demo');
    expect(scoreBody.data.categoryBreakdown.length).toBeGreaterThan(0);

    const evidenceRes = await fetch(`${baseUrl}/api/v1/companies/comp-cloudpulse/evidence`);
    expect(evidenceRes.status).toBe(200);
    const evBody = (await evidenceRes.json()) as {
      data: Array<{ verificationStatus: string; provenance: string }>;
    };
    expect(evBody.data.length).toBeGreaterThan(0);
    expect(evBody.data[0].verificationStatus).toBe('demo_sample');
  });

  it('returns 404 for unknown company', async () => {
    const { server, baseUrl } = await startTestServer();
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/v1/companies/does-not-exist`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('validates, sanitizes, redacts PII, and stores unverified evidence on POST', async () => {
    const { server, baseUrl } = await startTestServer();
    servers.push(server);

    const postRes = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        sourceUrl: 'https://example.com/review-1',
        description:
          '<script>alert(1)</script>Unexpected billing fee; contact me at user@example.com or 555-123-4567.',
      }),
    });

    expect(postRes.status).toBe(201);
    const postBody = (await postRes.json()) as {
      data: {
        description: string;
        verificationStatus: string;
        provenance: string;
        piiRedacted: boolean;
      };
    };
    expect(postBody.data.verificationStatus).toBe('unverified');
    expect(postBody.data.provenance).toBe('user_submitted');
    expect(postBody.data.piiRedacted).toBe(true);
    expect(postBody.data.description).not.toContain('<script>');
    expect(postBody.data.description).not.toContain('user@example.com');
    expect(postBody.data.description).toContain('[REDACTED_EMAIL]');
    expect(postBody.data.description).toContain('[REDACTED_PHONE]');
  });

  it('rejects invalid URLs, wrong Content-Type, oversized payloads, and missing auth in cognito mode', async () => {
    const { server, baseUrl } = await startTestServer('local-demo');
    servers.push(server);

    // 415 Unsupported Media Type
    const wrongType = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'hello',
    });
    expect(wrongType.status).toBe(415);

    // 400 Bad URL
    const badUrl = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'advertised_claim',
        sourceUrl: 'javascript:alert(1)',
        description: 'Valid length description with more than twenty characters.',
      }),
    });
    expect(badUrl.status).toBe(400);

    // 413 Payload Too Large (>16KB)
    const oversized = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'x'.repeat(20_000) }),
    });
    expect(oversized.status).toBe(413);

    // 401 Unauthorized when AUTH_MODE=cognito and no Bearer token
    const { server: authServer, baseUrl: authBaseUrl } = await startTestServer('cognito');
    servers.push(authServer);
    const unauth = await fetch(`${authBaseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauth.status).toBe(401);
  });

  it('rejects duplicate evidence with 409 while allowing distinct evidence and logging safely without PII', async () => {
    const { server, baseUrl, logs } = await startTestServer('local-demo');
    servers.push(server);

    const secretMarker = 'SECRET_BEARER_TOKEN_123';
    const privateText = 'Billing fee jumped unexpectedly; email private@example.com';

    const first = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretMarker}`,
      },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: privateText,
      }),
    });
    expect(first.status).toBe(201);
    expect(first.headers.get('x-request-id')).toBeTruthy();

    // Duplicate with different casing/whitespace -> 409 DUPLICATE_EVIDENCE
    const duplicate = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: '  billing fee jumped unexpectedly;   email private@example.com ',
      }),
    });
    expect(duplicate.status).toBe(409);
    const dupBody = (await duplicate.json()) as { error: { code: string } };
    expect(dupBody.error.code).toBe('DUPLICATE_EVIDENCE');

    // Distinct category with same description -> allowed (201)
    const distinctCategory = await fetch(`${baseUrl}/api/v1/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'support',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: privateText,
      }),
    });
    expect(distinctCategory.status).toBe(201);

    // Verify structured JSON logs contain operational metadata and zero PII/credentials/bodies
    expect(logs.length).toBe(3);
    const parsedFirstLog = JSON.parse(logs[0]) as Record<string, unknown>;
    expect(parsedFirstLog.requestId).toBeTruthy();
    expect(parsedFirstLog.route).toBe('/api/v1/evidence');
    expect(parsedFirstLog.statusCode).toBe(201);
    expect(typeof parsedFirstLog.latencyMs).toBe('number');
    expect(parsedFirstLog.timestamp).toBeTruthy();

    const allLogsJoined = logs.join('\n');
    expect(allLogsJoined).not.toContain(secretMarker);
    expect(allLogsJoined).not.toContain('private@example.com');
    expect(allLogsJoined).not.toContain('Billing fee jumped unexpectedly');
  });
});
