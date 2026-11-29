// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build as esbuildBundle } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import { createModerationHandler } from '../infrastructure/aws/moderationHandler.ts';
import {
  normalizeApiGatewayPath,
  stripApiGatewayStagePrefix,
} from '../infrastructure/aws/normalizeApiGatewayPath.ts';
import { createReadHandler } from '../infrastructure/aws/readHandler.ts';
import { createSubmitHandler } from '../infrastructure/aws/submitHandler.ts';
import { ConsoleJsonLogger } from '../infrastructure/logging/logger.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';
import { DEFAULT_BEDROCK_MODEL_ID } from '../infrastructure/ai/bedrockAiAnalyzer.ts';
import { buildCspPolicy, buildCustomHttpYaml } from '../../scripts/generate-amplify-headers.mjs';

describe('Deployment blocker fixes verification', () => {
  const silentLogger = new ConsoleJsonLogger(() => {});
  const root = process.cwd();

  it('uses Format: cjs on all three SAM Lambda functions and bundles moderationHandler cleanly', async () => {
    const template = readFileSync(resolve(root, 'infra/template.yaml'), 'utf8');
    const cjsMatches = [...template.matchAll(/Format:\s*cjs\b/g)];
    const esmMatches = [...template.matchAll(/Format:\s*esm\b/g)];
    expect(cjsMatches).toHaveLength(3);
    expect(esmMatches).toHaveLength(0);

    const outDir = resolve(root, 'dist-lambda');
    await esbuildBundle({
      entryPoints: [resolve(root, 'server/infrastructure/aws/moderationHandler.ts')],
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      outdir: outDir,
      outExtension: { '.js': '.cjs' },
    });

    const require = createRequire(import.meta.url);
    const bundledMod = require(resolve(outDir, 'moderationHandler.cjs')) as {
      handler: unknown;
      createModerationHandler: typeof createModerationHandler;
    };
    expect(typeof bundledMod.handler).toBe('function');
  });

  it('strips API Gateway stage prefixes safely without double-stripping or rewriting non-API paths', async () => {
    expect(stripApiGatewayStagePrefix('/v1/api/v1/companies', 'v1')).toBe('/api/v1/companies');
    expect(stripApiGatewayStagePrefix('/v1/api/v1/companies/comp-cloudpulse', 'v1')).toBe(
      '/api/v1/companies/comp-cloudpulse',
    );
    expect(stripApiGatewayStagePrefix('/v1/api/v1/moderation/queue', 'v1')).toBe(
      '/api/v1/moderation/queue',
    );
    expect(stripApiGatewayStagePrefix('/api/v1/companies', '$default')).toBe('/api/v1/companies');
    expect(stripApiGatewayStagePrefix('/api/v1/companies')).toBe('/api/v1/companies');
    expect(stripApiGatewayStagePrefix('/v1/other/path', 'v1')).toBe('/v1/other/path');
    expect(stripApiGatewayStagePrefix('/v2/companies')).toBe('/v2/companies');
    expect(stripApiGatewayStagePrefix('/v1/api/v1/companies?q=cloud', 'v1')).toBe(
      '/api/v1/companies?q=cloud',
    );
    expect(
      normalizeApiGatewayPath({
        rawPath: '/v1/api/v1/companies',
        requestContext: { stage: 'v1' },
      }),
    ).toBe('/api/v1/companies');

    const store = new LocalJsonStore(null);
    const readHandler = createReadHandler(new CompanyService(store, store), silentLogger);
    const modHandler = createModerationHandler(new EvidenceService(store, store), silentLogger);
    const submitHandler = createSubmitHandler(new EvidenceService(store, store), silentLogger);

    const stagedList = await readHandler({
      rawPath: '/v1/api/v1/companies',
      requestContext: { stage: 'v1', http: { method: 'GET' } },
    });
    expect(stagedList.statusCode).toBe(200);

    const stagedDetail = await readHandler({
      rawPath: '/v1/api/v1/companies/comp-cloudpulse',
      requestContext: { stage: 'v1', http: { method: 'GET' } },
    });
    expect(stagedDetail.statusCode).toBe(200);

    const stagedNonApi = await readHandler({
      rawPath: '/v1/other/path',
      requestContext: { stage: 'v1', http: { method: 'GET' } },
    });
    expect(stagedNonApi.statusCode).toBe(404);

    const stagedModQueue = await modHandler({
      rawPath: '/v1/api/v1/moderation/evidence',
      requestContext: {
        stage: 'v1',
        http: { method: 'GET' },
        authorizer: { jwt: { claims: { sub: 'mod-1', 'cognito:groups': '[moderators]' } } },
      },
    });
    expect(stagedModQueue.statusCode).toBe(200);

    const stagedSubmit = await submitHandler({
      rawPath: '/v1/api/v1/evidence',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: 'Stage-prefixed submission validation check.',
      }),
      requestContext: {
        stage: 'v1',
        http: { method: 'POST' },
        authorizer: { jwt: { claims: { sub: 'user-1' } } },
      },
    });
    expect(stagedSubmit.statusCode).toBe(201);
  });

  it('removes conflicting static CSP headers from amplify.yml and generates exact non-wildcard CSP headers', () => {
    const amplifyYml = readFileSync(resolve(root, 'amplify.yml'), 'utf8');
    expect(amplifyYml).not.toContain('customHeaders:');
    expect(amplifyYml).not.toContain('Content-Security-Policy');
    expect(amplifyYml).not.toContain("connect-src 'self'");
    expect(amplifyYml).not.toContain('*.execute-api');
    expect(amplifyYml).not.toContain('*.amazoncognito.com');
    expect(amplifyYml).not.toContain('unsafe-inline');
    expect(amplifyYml).not.toContain('unsafe-eval');

    const csp = buildCspPolicy({
      apiUrl: 'https://abc123.execute-api.ap-southeast-1.amazonaws.com/v1',
      cognitoDomain: 'trulense-dev-123456789012.auth.ap-southeast-1.amazoncognito.com',
      region: 'ap-southeast-1',
    });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('https://fonts.googleapis.com');
    expect(csp).toContain('https://fonts.gstatic.com');
    expect(csp).toContain(
      "connect-src 'self' https://abc123.execute-api.ap-southeast-1.amazonaws.com https://trulense-dev-123456789012.auth.ap-southeast-1.amazoncognito.com https://cognito-idp.ap-southeast-1.amazonaws.com",
    );
    expect(csp).not.toContain('*');
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');

    const yaml = buildCustomHttpYaml({
      apiUrl: 'https://abc123.execute-api.ap-southeast-1.amazonaws.com/v1',
      cognitoDomain: 'trulense-dev-123456789012.auth.ap-southeast-1.amazoncognito.com',
      region: 'ap-southeast-1',
    });
    expect(yaml).toContain('customHeaders:');
    expect(yaml).toContain('Strict-Transport-Security');
  });

  it('disables Lambda reserved concurrency by default while keeping opt-in parameters within budget', () => {
    const template = readFileSync(resolve(root, 'infra/template.yaml'), 'utf8');
    const getDefault = (param: string): number => {
      const m = template.match(new RegExp(`${param}:[\\s\\S]*?Default:\\s*(\\d+)`));
      expect(m, `Missing Default for ${param}`).not.toBeNull();
      return Number(m![1]);
    };

    const budget = getDefault('AccountLambdaConcurrencyBudget');
    const readCap = getDefault('ReadReservedConcurrentExecutions');
    const submitCap = getDefault('SubmitReservedConcurrentExecutions');
    const modCap = getDefault('ModerationReservedConcurrentExecutions');

    expect(budget).toBe(10);
    expect(readCap + submitCap + modCap).toBeLessThanOrEqual(budget);
    expect(template).toMatch(/EnableReservedConcurrency:[\s\S]*?Default:\s*'false'/);
    expect(template).toContain('UseReservedConcurrency: !Equals [!Ref EnableReservedConcurrency, \'true\']');
    expect(template).toContain('- !Ref AWS::NoValue');
    expect(DEFAULT_BEDROCK_MODEL_ID).toBe('apac.amazon.nova-micro-v1:0');
    expect(template).toContain('Default: apac.amazon.nova-micro-v1:0');
  });

  it('returns HTTP 400 for malformed percent-encoded route parameters across read and moderation handlers', async () => {
    const store = new LocalJsonStore(null);
    const readHandler = createReadHandler(new CompanyService(store, store), silentLogger);
    const modHandler = createModerationHandler(new EvidenceService(store, store), silentLogger);

    for (const path of [
      '/api/v1/companies/%E0%A4%A',
      '/v1/api/v1/companies/%E0%A4%A/evidence',
      '/v1/api/v1/companies/%E0%A4%A/score',
      '/v1/api/v1/companies/%E0%A4%A/analysis',
    ]) {
      const res = await readHandler({
        rawPath: path,
        requestContext: { stage: 'v1', http: { method: 'GET' } },
      });
      expect(res.statusCode).toBe(400);
    }

    const modMalformed = await modHandler({
      rawPath: '/v1/api/v1/moderation/evidence/%E0%A4%A/ev-1/decision',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'approve' }),
      requestContext: {
        stage: 'v1',
        http: { method: 'POST' },
        authorizer: { jwt: { claims: { sub: 'mod-1', 'cognito:groups': '[moderators]' } } },
      },
    });
    expect(modMalformed.statusCode).toBe(400);

    const modMalformedEvId = await modHandler({
      rawPath: '/v1/api/v1/moderation/evidence/comp-cloudpulse/%ZZ/decision',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'approve' }),
      requestContext: {
        stage: 'v1',
        http: { method: 'POST' },
        authorizer: { jwt: { claims: { sub: 'mod-1', 'cognito:groups': '[moderators]' } } },
      },
    });
    expect(modMalformedEvId.statusCode).toBe(400);
  });
});
