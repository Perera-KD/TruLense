#!/usr/bin/env node
/**
 * Post-deployment end-to-end smoke test for a live TruLense AWS stack.
 * Does NOT deploy or modify infrastructure; runs HTTP checks against a supplied API_BASE_URL.
 *
 * Required env vars:
 *   API_BASE_URL           Base HTTP API URL (e.g. https://<api-id>.execute-api.ap-southeast-1.amazonaws.com/v1)
 * Optional env vars (for authenticated / moderation / Cognito checks):
 *   USER_BEARER_TOKEN      Cognito access token for an ordinary non-moderator user
 *   MODERATOR_BEARER_TOKEN Cognito access token for a user in the `moderators` group
 *   COGNITO_DOMAIN         Hosted UI hostname (without https://)
 *   COGNITO_CLIENT_ID      Cognito App Client ID
 *   AMPLIFY_ORIGIN         Deployed Amplify https:// origin to verify OAuth redirect_uri
 *   TEST_COMPANY_ID        Target company ID (default: comp-cloudpulse)
 */
import assert from 'node:assert/strict';

const apiBaseUrl = (process.env.API_BASE_URL ?? '').replace(/\/+$/, '');
if (!apiBaseUrl) {
  console.error('Missing API_BASE_URL. Example: API_BASE_URL=https://xxx.execute-api.ap-southeast-1.amazonaws.com/v1 node scripts/smoke-test-aws.mjs');
  process.exit(1);
}

const companyId = process.env.TEST_COMPANY_ID ?? 'comp-cloudpulse';
const userToken = process.env.USER_BEARER_TOKEN ?? '';
const modToken = process.env.MODERATOR_BEARER_TOKEN ?? '';
const cognitoDomain = (process.env.COGNITO_DOMAIN ?? '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
const cognitoClientId = process.env.COGNITO_CLIENT_ID ?? '';
const amplifyOrigin = (process.env.AMPLIFY_ORIGIN ?? '').replace(/\/+$/, '');

async function apiJson(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function main() {
  console.log(`1. Public company listing: GET ${apiBaseUrl}/api/v1/companies`);
  const list = await apiJson('/api/v1/companies');
  assert.equal(list.status, 200, `Expected 200, got ${list.status}`);
  assert.ok(Array.isArray(list.json?.data) && list.json.data.length > 0, 'Expected non-empty company list');

  console.log(`2. Company detail & baseline score: ${companyId}`);
  const detail = await apiJson(`/api/v1/companies/${encodeURIComponent(companyId)}`);
  assert.equal(detail.status, 200, `Expected 200 detail, got ${detail.status}`);
  const baselineScore = await apiJson(`/api/v1/companies/${encodeURIComponent(companyId)}/score`);
  assert.equal(baselineScore.status, 200, `Expected 200 score, got ${baselineScore.status}`);
  const baseSampleSize = baselineScore.json?.data?.evidenceSampleSize;

  console.log('3. Unauthenticated moderation queue must fail (401)');
  const unauthMod = await apiJson('/api/v1/moderation/evidence');
  assert.equal(unauthMod.status, 401, `Expected 401 unauthenticated moderation, got ${unauthMod.status}`);

  if (userToken) {
    console.log('4. Non-moderator access to moderation endpoint must return 403');
    const forbiddenMod = await apiJson('/api/v1/moderation/evidence', { token: userToken });
    assert.equal(forbiddenMod.status, 403, `Expected 403 for non-moderator, got ${forbiddenMod.status}`);

    const nonce = Date.now();
    console.log('5. Authenticated contributor submits pending evidence (must not alter score)');
    const submitApprove = await apiJson('/api/v1/evidence', {
      method: 'POST',
      token: userToken,
      body: {
        companyId,
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: `Smoke test pending evidence for approval ${nonce}`,
      },
    });
    assert.equal(submitApprove.status, 201, `Expected 201 submit, got ${submitApprove.status}`);
    assert.equal(submitApprove.json?.data?.verificationStatus, 'pending');
    const approveId = submitApprove.json?.data?.id;

    const scoreWhilePending = await apiJson(`/api/v1/companies/${encodeURIComponent(companyId)}/score`);
    assert.equal(scoreWhilePending.json?.data?.evidenceSampleSize, baseSampleSize, 'Pending evidence must not change sampleSize');

    const submitReject = await apiJson('/api/v1/evidence', {
      method: 'POST',
      token: userToken,
      body: {
        companyId,
        category: 'privacy',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: `Smoke test pending evidence for rejection ${nonce}`,
      },
    });
    assert.equal(submitReject.status, 201);
    const rejectId = submitReject.json?.data?.id;

    if (modToken) {
      console.log('6. Moderator queue retrieval & approve/reject workflow');
      const queue = await apiJson('/api/v1/moderation/evidence', { token: modToken });
      assert.equal(queue.status, 200, `Expected 200 moderator queue, got ${queue.status}`);
      const ids = (queue.json?.data ?? []).map((item) => item.id);
      assert.ok(ids.includes(approveId) && ids.includes(rejectId), 'Queue must contain submitted pending items');

      const rejectRes = await apiJson(
        `/api/v1/moderation/evidence/${encodeURIComponent(companyId)}/${encodeURIComponent(rejectId)}/decision`,
        {
          method: 'POST',
          token: modToken,
          body: { action: 'reject', reason: 'Smoke test rejection verification' },
        },
      );
      assert.equal(rejectRes.status, 200);
      assert.equal(rejectRes.json?.data?.verificationStatus, 'rejected');

      const approveRes = await apiJson(
        `/api/v1/moderation/evidence/${encodeURIComponent(companyId)}/${encodeURIComponent(approveId)}/decision`,
        {
          method: 'POST',
          token: modToken,
          body: { action: 'approve', reason: 'Smoke test approval verification' },
        },
      );
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.json?.data?.verificationStatus, 'verified');

      const publicEvidence = await apiJson(`/api/v1/companies/${encodeURIComponent(companyId)}/evidence`);
      assert.equal(publicEvidence.status, 200);
      const publicIds = (publicEvidence.json?.data ?? []).map((item) => item.id);
      assert.ok(publicIds.includes(approveId), 'Approved evidence must be visible publicly');
      assert.ok(!publicIds.includes(rejectId), 'Rejected evidence must remain hidden publicly');

      const afterScore = await apiJson(`/api/v1/companies/${encodeURIComponent(companyId)}/score`);
      assert.equal(afterScore.json?.data?.evidenceSampleSize, baseSampleSize + 1, 'Approved evidence must increment sampleSize by 1');
    } else {
      console.log('6. Skipping moderator decision checks (MODERATOR_BEARER_TOKEN not provided).');
    }
  } else {
    console.log('4-6. Skipping authenticated contributor/moderator checks (USER_BEARER_TOKEN not provided).');
  }

  if (cognitoDomain && cognitoClientId && amplifyOrigin) {
    console.log('7. Checking Cognito Hosted UI OAuth2 authorize endpoint with Amplify callback');
    const url = `https://${cognitoDomain}/oauth2/authorize?client_id=${encodeURIComponent(cognitoClientId)}&response_type=code&scope=openid+email&redirect_uri=${encodeURIComponent(amplifyOrigin)}&code_challenge=test_challenge_12345678901234567890123456789012&code_challenge_method=S256`;
    const res = await fetch(url, { redirect: 'manual' });
    assert.ok(res.status >= 200 && res.status < 400, `Unexpected Cognito authorize status ${res.status}`);
  } else {
    console.log('7. Skipping Cognito Hosted UI redirect check (COGNITO_DOMAIN/COGNITO_CLIENT_ID/AMPLIFY_ORIGIN not provided).');
  }

  console.log('Smoke test checks completed successfully.');
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
