# TruLense — Phase 3E Validation & Deployment-Readiness Report

- **Target AWS Region:** `ap-southeast-1` (Asia Pacific — Singapore)
- **Validated Commit Hash:** `b04c695a8ca9cf60ffef7a876d5b8e5fe0d08092` (`main`)
- **GitHub Actions Workflow Run:** https://github.com/Perera-KD/TruLense/actions/runs/46128773992
- **AWS Provisioning Status:** **No AWS resources were provisioned and no AWS costs were incurred.**

---

## 1. Verified in CI (GitHub Actions Run `46128773992`)

| Check | Job / Step | Actual Result |
| :--- | :--- | :--- |
| `cfn-lint infra/template.yaml` | `iac-validate` / Step 7 | **Passed** |
| `sam validate --template-file infra/template.yaml --lint --region ap-southeast-1` | `iac-validate` / Step 7 | **Passed** |
| `sam build --template-file infra/template.yaml` | `iac-validate` / Step 8 | **Passed** (after exposing `node_modules/.bin/esbuild` on `PATH` in `b04c695`) |
| `npm run lint` | `verify` / Step 5 | **Passed** |
| `npm run typecheck` | `verify` / Step 6 | **Passed** |
| `npm test` | `verify` / Step 7 | **Passed** |
| `npm run build` | `verify` / Step 8 | **Passed** |

*(Note: Initial run `46128652090` on `a7d10a9` passed `cfn-lint` and `sam validate --lint` but failed `sam build` because `esbuild` was not on `PATH` during the SAM build step. Exposing `$PWD/node_modules/.bin` on `$GITHUB_PATH` in `b04c695` resolved this.)*

---

## 2. Verified Locally

| Check | Actual Result |
| :--- | :--- |
| `npm.cmd run lint` | **Passed** (`eslint .`, 0 errors) |
| `npm.cmd run typecheck` | **Passed** (`tsc --noEmit && tsc -p tsconfig.server.json --noEmit`) |
| `npm.cmd test` | **Passed** (9 test files, 51 tests passed) |
| `npm.cmd run build` | **Passed** (`dist/assets/index-CTm__jXy.js` 305.35 kB, gzip 90.21 kB) |
| `npm.cmd run build:lambda` | **Passed** (`dist-lambda/readHandler.cjs` 1.3 MB, `dist-lambda/submitHandler.cjs` 1.3 MB) |
| `npm.cmd audit --omit=dev` | **Passed** (`found 0 vulnerabilities`) |

---

## 3. Security & Architecture Review Summary

- **Cognito Authorization Code + PKCE:** [authService.ts](../../src/services/authService.ts) generates cryptographic `state` and `code_verifier`, computes `S256` `code_challenge` via `crypto.subtle.digest`, validates `state` on callback, exchanges codes at `/oauth2/token` with no client secret, handles OAuth errors, and refreshes expired access tokens via `refresh_token`.
- **Token Separation:** [companyService.ts](../../src/services/companyService.ts) attaches the Cognito **access token** (not ID token) as `Authorization: Bearer <token>` on `POST /api/v1/evidence`. Public company browsing (`GET`) works without login.
- **Backend JWT Verification:** [cognitoJwtVerifier.ts](../../server/infrastructure/auth/cognitoJwtVerifier.ts) verifies RS256 signature against JWKS, `iss`, `aud`/`client_id`, `exp`, and `token_use`.
- **DynamoDB Least Privilege & Atomicity:** [template.yaml](../../infra/template.yaml) scopes `ReadCompaniesFunction` to `GetItem`/`Query` on table + `GSI1`, and `SubmitEvidenceFunction` to `GetItem`/`PutItem`/`UpdateItem`/`ConditionCheckItem`/`TransactWriteItems` on table ARN only (no wildcards, no `Scan`, no `DeleteItem`). [dynamoDbRepository.ts](../../server/infrastructure/persistence/dynamoDbRepository.ts) persists evidence, content-hash lock, and `evidenceSampleSize` atomically in a single `TransactWriteCommand`.
- **Fail-Closed Production & Safe Logging:** [server.ts](../../server/infrastructure/http/server.ts) refuses `NODE_ENV=production`; [envConfig.ts](../../server/infrastructure/config/envConfig.ts) rejects `ENVIRONMENT=prod` with `AUTH_MODE !== 'cognito'` or missing `TABLE_NAME`. [logger.ts](../../server/infrastructure/logging/logger.ts) logs operational metadata only. Local `MockAiAnalyzer` and `LocalJsonStore` remain intact.

---

## 4. Cost Assumptions (`ap-southeast-1`, \$80 Credit Constraint)

Full breakdown is in [DEPLOYMENT.md](./DEPLOYMENT.md):
- **Cognito 10,000-MAU allowance:** Assuming the 10,000-MAU Essentials allowance, 100 MAUs = **\$0.00/month** (estimated recurring total: **~\$0.90–\$1.20/month `dev`**, **~\$1.15–\$1.45/month `prod` with PITR**).
- **Without Cognito 10,000-MAU allowance:** 100 MAUs at ~\$0.015/MAU = **~\$1.50/month** (estimated recurring total: **~\$2.40–\$2.70/month `dev`**, **~\$2.65–\$2.95/month `prod`**).
- **Other Free Tier assumptions:** **None** — API Gateway, Lambda, DynamoDB, CloudWatch, Amplify, and Data Transfer are estimated at full on-demand unit rates without Free Tier offsets.
- **Important:** AWS credits (\$80 remaining, \$50 planned max, \$30 reserve) do not make services free, estimates are not guaranteed maximum costs, and `TruLenseMonthlyBudget` alerts are **notifications only, not hard spending caps**.

---

## 5. Not Yet Verified Against Live AWS (Remaining Blockers)

1. **Live Cognito Hosted UI end-to-end flow:** `buildCognitoAuthorizeUrl`, `handleCognitoCallback`, and `ensureValidAccessToken` are verified with mocked `/oauth2/token` responses, not against a provisioned `TruLenseUserPool` / `TruLenseUserPoolClient` (`AllowedOAuthFlows: code`, callback URL match).
2. **Live API Gateway + Lambda + DynamoDB execution:** Verified locally with mocked `docClient` and `esbuild` bundles, not against a live `ap-southeast-1` stack.
3. **Post-deploy demo seeding:** `TABLE_NAME=trulense-core-<env> AWS_REGION=ap-southeast-1 npm.cmd run seed:aws` must be run once after `TruLenseCoreTable` is created.

---

## 6. Requires Explicit Approval

- Any `sam deploy`, `aws cloudformation deploy`, Amplify branch connection, or `npm.cmd run seed:aws` against AWS requires **explicit user approval** first.
