# TruLense — Pre-Deployment Security & Readiness Audit (`ap-southeast-1`)

- **Audit Date:** 2026-11-28
- **Target AWS Region:** `ap-southeast-1` (Asia Pacific — Singapore)
- **Baseline Commit:** `58ae13f` (`verify` and `iac-validate` passing in CI run `46170771238`)
- **Deployment Status:** **NOT DEPLOYED.** Zero AWS resources provisioned; \$0.00 AWS spend.

---

## 1. Executive Summary

**Verdict: Ready for controlled `dev` deployment after resolving the Cognito Hosted UI OAuth blocker and providing required owner parameters.**

TruLense's application code, modular 4-layer architecture, verified-only deterministic scoring, moderation workflow, Bedrock integration (`EnableBedrock=false` by default), and `cfn-guard` / `cfn-lint` / `sam validate --lint` CI checks are implemented and tested locally and in CI. However, **first live deployment requires** adding Cognito Hosted UI OAuth2 PKCE configuration (`AWS::Cognito::UserPoolDomain`, `AllowedOAuthFlows`, `CallbackURLs`) to `infra/template.yaml` and supplying environment-specific parameters (`CorsAllowedOrigin`, `BudgetAlertEmail`).

---

## 2. What Is Ready

- **SAM IaC & CI Guardrails (`infra/template.yaml`, `guardrails/trulense-wa.guard`):**
  - Validated by `cfn-lint`, `sam validate --lint --region ap-southeast-1`, `sam build`, and `cfn-guard 3.1.2` (9 rules mapped to verified Well-Architected BP IDs, plus positive `dev`/`prod` and negative violation fixtures).
  - DynamoDB `TruLenseCoreTable` uses `PAY_PER_REQUEST`, `SSEEnabled: true`, prod-only PITR (`!If [IsProd, true, false]`), and `GSI1` for zero-Scan company and moderation queue queries.
  - All three Lambda functions (`ReadCompaniesFunction`, `SubmitEvidenceFunction`, `ModerateEvidenceFunction`) use `nodejs22.x`, `arm64`, 7-day `LogGroup` retention, `AWS::CloudWatch::Alarm` error alarms, and least-privilege DynamoDB IAM policies (no `*`, no `Scan`, no `DeleteItem`).
- **Application Security & Integrity:**
  - `NODE_ENV=production` refuses `LocalJsonStore`; `loadLambdaConfig` fails closed if `ENVIRONMENT=prod` and `AUTH_MODE !== 'cognito'`.
  - RS256 JWKS signature + `iss`/`aud`/`client_id`/`exp`/`token_use` verification (`CognitoJwtVerifier`), plus server-side `moderators` group enforcement (`requireModeratorAuth`, `createModerationHandler`).
  - `POST /api/v1/evidence` forces `verificationStatus: 'pending'`, sanitizes HTML, redacts PII, deduplicates via SHA-256 `contentHash`, and never increments `evidenceSampleSize` until moderator approval (`TransactWriteCommand` with conditional `verificationStatus = :pendingStatus`).
  - Public `GET /evidence` excludes `rejected` records and strips `moderatorSub` / `moderationHistory`.
  - AI output is schema-validated (`validateAIAnalysisOutput`, `validateClaimExtractionOutput`), rejects score smuggling, filters hallucinated IDs, isolates untrusted text in XML delimiters, and leaves `BedrockAiAnalyzer` disabled by default (`EnableBedrock=false`).

---

## 3. Security & Readiness Findings

| Severity | Finding | Location | Impact & Remediation |
| :--- | :--- | :--- | :--- |
| **High** | **Cognito Hosted UI OAuth2 PKCE settings missing in SAM** | `infra/template.yaml:103-112` | `TruLenseUserPoolClient` omits `UserPoolDomain`, `AllowedOAuthFlows: [code]`, `AllowedOAuthScopes`, and `CallbackURLs` required by `src/services/authService.ts`. **Fix before live auth:** Add `AWS::Cognito::UserPoolDomain` and OAuth PKCE client properties parameterized for `dev`/`prod` callback URLs. |
| **Medium** | **CloudWatch Error Alarms have no `AlarmActions` (SNS)** | `infra/template.yaml:358-408` | `ReadErrorsAlarm`, `SubmitErrorsAlarm`, and `ModerationErrorsAlarm` trigger in CloudWatch but do not notify operators. **Fix:** Add an optional `AWS::SNS::Topic` subscription when `BudgetAlertEmail` is provided. |
| **Medium** | **`ReadCompaniesFunction` has no `ReservedConcurrentExecutions` cap** | `infra/template.yaml:170-238` | `SubmitEvidenceFunction` and `ModerateEvidenceFunction` cap concurrency at `2`, whereas `ReadCompaniesFunction` (which handles `POST /extract-claims` when `EnableBedrock=true`) has no cap. **Fix:** Set `ReservedConcurrentExecutions` (e.g., `5–10`) before enabling Bedrock in prod. |
| **Medium** | **`CorsAllowedOrigin` defaults to `http://localhost:5173`** | `infra/template.yaml:14-15` | Safe for local dev, but `prod` deployments must override `CorsAllowedOrigin` to the Amplify `https://` origin. |
| **Medium** | **`BudgetAlertEmail` defaults to empty string** | `infra/template.yaml:27-29,410-445` | `TruLenseMonthlyBudget` is skipped unless `BudgetAlertEmail` is supplied at deploy time. Always pass `BudgetAlertEmail` on first deploy. |
| **Low** | **In-memory AI SHA-256 cache resets on Lambda cold start** | `server/infrastructure/ai/bedrockAiAnalyzer.ts` | Bounded to 100 entries per container; cold starts re-invoke Bedrock on repeat inputs until DynamoDB AI caching is added. |

---

## 4. Deployment Blockers & Required Owner Configuration

### Blockers Before Live Cognito Auth Works End-to-End
1. Add `AWS::Cognito::UserPoolDomain` and OAuth2 `code` flow + `CallbackURLs` / `LogoutURLs` to `TruLenseUserPoolClient` in `infra/template.yaml`.

### Configuration Required From Project Owner
- **Confirm remaining AWS credits** in AWS Billing Console (estimated ~\$80 USD; planning target <\$50 spend, ~\$30 reserve).
- **Provide `BudgetAlertEmail`** for `TruLenseMonthlyBudget` (`50%` / `80%` actual, `100%` forecasted of `\$50/mo`).
- **Provide Amplify / production `CorsAllowedOrigin`** (`https://<app-id>.amplifyapp.com`).
- **Set frontend Vite env vars** in Amplify Hosting: `VITE_DATA_MODE=api`, `VITE_API_BASE_URL` (from `HttpApiUrl` output), `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID`, `VITE_COGNITO_REDIRECT_URI`.
- **Create moderator user(s)** in Cognito and add them to `TruLenseModeratorsGroup` (`moderators`).

---

## 5. Estimated AWS Costs (`ap-southeast-1` — Singapore, No Free Tier Assumed)

> **Important:** Do **not** assume Free Tier eligibility or that AWS credits make services free. **AWS Budgets alerts are notifications only, not hard spending caps**, and AWS billing data can lag by several hours.

**Baseline Usage Assumptions:** 50,000 `GET` + 2,000 `POST` requests/month (~2 KB avg), 100 MAUs, <1 GB DynamoDB, ~50 MB/month CloudWatch Logs (7-day retention), 3 standard-resolution Alarms, Amplify Hosting (~10 build min/mo, ~1 GB transfer out).

| Scenario | Estimated Monthly Recurring (`ap-southeast-1`) | Primary Cost Drivers |
| :--- | :--- | :--- |
| **Dev (Bedrock Disabled)** | **~\$0.95 – \$1.25 / mo** *(with Cognito 10k MAU allowance)*<br>**~\$2.45 – \$2.75 / mo** *(without 10k MAU allowance)* | Amplify (~\$0.27), DynamoDB storage (~\$0.29), 3 CloudWatch Alarms (\$0.30), API GW + Lambda (~\$0.09), Cognito (\$0.00–\$1.50) |
| **Prod (Bedrock Disabled, PITR On)** | **~\$1.20 – \$1.50 / mo** *(with Cognito allowance)*<br>**~\$2.70 – \$3.00 / mo** *(without allowance)* | Same as Dev + DynamoDB PITR (~\$0.23/mo for <1 GB) |
| **Optional: Bedrock Enabled (`amazon.nova-micro-v1:0`)** | **+\$0.09 / mo** *(500 uncached calls)* to **+\$0.87 / mo** *(5,000 uncached calls)* | ~\$0.000174 per uncached call (`AI_MAX_INPUT_CHARS=10000`, `AI_MAX_OUTPUT_TOKENS=800`, ~\$0.037/1M input, ~\$0.148/1M output) |

- **One-Time Setup Cost:** <\$0.05 (SAM S3 artifact upload, initial Amplify build, `seed:aws` conditional writes).
- **Unexpected Charge Risks:** Unthrottled public traffic spikes on `ReadCompaniesFunction`, repeated uncached `POST /extract-claims` calls if `EnableBedrock=true`, or large CloudWatch log volume if debug logging were added.

---

## 6. Recommended Deployment Sequence (Requires Explicit Approval)

1. Confirm AWS credit balance and IAM deployment permissions in `ap-southeast-1`.
2. Add Cognito Hosted UI domain & OAuth callback URLs to `infra/template.yaml` and re-run CI (`cfn-lint`, `sam validate --lint`, `cfn-guard`).
3. Deploy `dev` stack via `sam build && sam deploy` with `EnvironmentName=dev`, `EnableBedrock=false`, `BudgetAlertEmail=<email>`, and `CorsAllowedOrigin=<origin>`.
4. Run `TABLE_NAME=trulense-core-dev AWS_REGION=ap-southeast-1 npm.cmd run seed:aws`.
5. Create test contributor & moderator users and add moderator to `moderators` group (`aws cognito-idp admin-add-user-to-group`).
6. Configure Amplify Hosting env vars and build frontend (`amplify.yml`).
7. Smoke-test `GET /companies`, Cognito PKCE login, `POST /evidence` (`pending`), moderator approval (`verified`), and score update.
8. Only after explicit approval and model-access check (`list-inference-profiles`), optionally enable `EnableBedrock=true`.

---

## 7. Checks Not Verified Without AWS Credentials or Deployment

- Live `sam deploy` / CloudFormation stack creation in `ap-southeast-1`.
- Live Cognito Hosted UI OAuth2 PKCE redirect, token exchange, and `moderators` group claim issuance.
- Live API Gateway `CognitoAuthorizer` + Lambda + DynamoDB `TransactWriteItems` execution.
- Live `aws bedrock list-inference-profiles` / `amazon.nova-micro-v1:0` invocation in `ap-southeast-1`.
- Live `TruLenseMonthlyBudget` email delivery and CloudWatch Alarm state transitions.
