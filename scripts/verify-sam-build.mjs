#!/usr/bin/env node
/**
 * CI smoke test that loads the ACTUAL SAM-built CommonJS Lambda artifacts from
 * `.aws-sam/build/` (produced by `sam build --template-file infra/template.yaml`),
 * verifies they load as CommonJS without ESM/CJS incompatibilities, and invokes
 * the real read, submit, and moderation handlers with stage-prefixed API Gateway
 * events, malformed URLs (HTTP 400), and auth checks (no live AWS calls).
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Module } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const samBuildRoot = resolve(process.cwd(), '.aws-sam', 'build');

function loadBuiltCjsBundle(bundlePath) {
  const code = readFileSync(bundlePath, 'utf8');
  assert.ok(
    !(/^\s*export\s+/m.test(code)),
    `Built SAM artifact ${bundlePath} appears to be ESM instead of CommonJS`,
  );
  const mod = new Module(bundlePath, null);
  mod.filename = bundlePath;
  mod.paths = Module._nodeModulePaths(dirname(bundlePath));
  mod._compile(code, bundlePath);
  return mod.exports;
}

function findBuiltHandler(functionLogicalId, baseName) {
  const fnDir = join(samBuildRoot, functionLogicalId);
  assert.ok(existsSync(fnDir), `Expected SAM build directory: ${fnDir}`);

  const stack = [fnDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.name === `${baseName}.js` || entry.name === `${baseName}.cjs`) {
        return fullPath;
      }
    }
  }
  throw new Error(`Could not locate built ${baseName}.js/.cjs in ${fnDir}`);
}

async function main() {
  // Set safe test env vars (never connects to real AWS)
  process.env.TABLE_NAME = 'trulense-ci-test-table';
  process.env.ENVIRONMENT = 'dev';
  process.env.AUTH_MODE = 'cognito';
  process.env.ENABLE_BEDROCK = 'false';
  process.env.AI_PROVIDER = 'mock';

  const readPath = findBuiltHandler('ReadCompaniesFunction', 'readHandler');
  const submitPath = findBuiltHandler('SubmitEvidenceFunction', 'submitHandler');
  const modPath = findBuiltHandler('ModerateEvidenceFunction', 'moderationHandler');

  console.log('Loaded built SAM CJS artifacts:');
  console.log(' - Read:', readPath);
  console.log(' - Submit:', submitPath);
  console.log(' - Moderation:', modPath);

  const readBundle = loadBuiltCjsBundle(readPath);
  const submitBundle = loadBuiltCjsBundle(submitPath);
  const modBundle = loadBuiltCjsBundle(modPath);

  assert.equal(typeof readBundle.handler, 'function', 'Read handler must be exported');
  assert.equal(typeof submitBundle.handler, 'function', 'Submit handler must be exported');
  assert.equal(typeof modBundle.handler, 'function', 'Moderation handler must be exported');

  // 1. Real handler() entry points: verify auth/validation gates execute before DynamoDB
  const malformedDirect = await readBundle.handler({
    rawPath: '/v1/api/v1/companies/%E0%A4%A',
    requestContext: { stage: 'v1', http: { method: 'GET' } },
  });
  assert.equal(malformedDirect.statusCode, 400, 'Built read handler must return 400 on malformed URL');

  const unauthSubmit = await submitBundle.handler({
    rawPath: '/v1/api/v1/evidence',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
    requestContext: { stage: 'v1', http: { method: 'POST' } },
  });
  assert.equal(unauthSubmit.statusCode, 401, 'Built submit handler must reject unauthenticated requests (401)');

  const nonModQueue = await modBundle.handler({
    rawPath: '/v1/api/v1/moderation/evidence',
    requestContext: {
      stage: 'v1',
      http: { method: 'GET' },
      authorizer: { jwt: { claims: { sub: 'user-1' } } },
    },
  });
  assert.equal(nonModQueue.statusCode, 403, 'Built moderation handler must reject non-moderators (403)');

  const malformedMod = await modBundle.handler({
    rawPath: '/v1/api/v1/moderation/evidence/%E0%A4%A/ev-1/decision',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'approve' }),
    requestContext: {
      stage: 'v1',
      http: { method: 'POST' },
      authorizer: { jwt: { claims: { sub: 'mod-1', 'cognito:groups': '[moderators]' } } },
    },
  });
  assert.equal(malformedMod.statusCode, 400, 'Built moderation handler must return 400 on malformed URL');

  // 2. Stage-prefixed routing via built handler factories with in-memory store (no AWS calls)
  const { LocalJsonStore } = await import('../server/infrastructure/persistence/localJsonStore.ts');
  const { CompanyService } = await import('../server/application/companyService.ts');
  const { EvidenceService } = await import('../server/application/evidenceService.ts');
  const { normalizeApiGatewayPath } = await import('../server/infrastructure/aws/normalizeApiGatewayPath.ts');

  const store = new LocalJsonStore(null);
  const readFn = readBundle.createReadHandler(new CompanyService(store, store));
  const submitFn = submitBundle.createSubmitHandler(new EvidenceService(store, store));
  const modFn = modBundle.createModerationHandler(new EvidenceService(store, store));

  const listRes = await readFn({
    rawPath: '/v1/api/v1/companies',
    requestContext: { stage: 'v1', http: { method: 'GET' } },
  });
  assert.equal(listRes.statusCode, 200);
  assert.ok(JSON.parse(listRes.body).count > 0);

  const detailRes = await readFn({
    rawPath: '/v1/api/v1/companies/comp-cloudpulse',
    requestContext: { stage: 'v1', http: { method: 'GET' } },
  });
  assert.equal(detailRes.statusCode, 200);

  // Verify stage-prefix normalization on /v1/api/v1/moderation/queue as well
  assert.equal(
    normalizeApiGatewayPath({
      rawPath: '/v1/api/v1/moderation/queue',
      requestContext: { stage: 'v1' },
    }),
    '/api/v1/moderation/queue',
  );

  const submitRes = await submitFn({
    rawPath: '/v1/api/v1/evidence',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      companyId: 'comp-cloudpulse',
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      description: 'SAM build artifact smoke test submission.',
    }),
    requestContext: {
      stage: 'v1',
      http: { method: 'POST' },
      authorizer: { jwt: { claims: { sub: 'ci-user-1' } } },
    },
  });
  assert.equal(submitRes.statusCode, 201);
  assert.equal(JSON.parse(submitRes.body).data.verificationStatus, 'pending');

  const modQueueRes = await modFn({
    rawPath: '/v1/api/v1/moderation/evidence',
    requestContext: {
      stage: 'v1',
      http: { method: 'GET' },
      authorizer: { jwt: { claims: { sub: 'ci-mod-1', 'cognito:groups': '[moderators]' } } },
    },
  });
  assert.equal(modQueueRes.statusCode, 200);
  assert.ok(JSON.parse(modQueueRes.body).count >= 1);

  console.log('SAM build CJS artifact smoke tests passed.');
}

main().catch((err) => {
  console.error('SAM build artifact smoke test failed:', err);
  process.exit(1);
});
