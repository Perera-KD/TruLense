# Deployment Readiness & Security Guide — trulense (Phase 3A)

> **Status:** AWS integrations implemented in code & SAM template — **NOT DEPLOYED**. No AWS resources have been provisioned.

## 1. Implemented vs. Planned AWS Integration

| Component | Current Status (Pre-Deploy Ready) | Planned for Deployment |
| :--- | :--- | :--- |
| **Cognito RS256 JWT Verification & Hosted UI PKCE** | **Implemented** (`CognitoJwtVerifier` + `TruLenseUserPoolDomain` + OAuth2 `code` flow in `infra/template.yaml`) | Wire `CognitoHostedUiDomain` & `UserPoolClientId` outputs to Amplify `VITE_COGNITO_*` env vars |
| **Lambda Handler Entry Points** | **Implemented** (`readHandler.ts`, `submitHandler.ts`, `moderationHandler.ts` + opt-in `ReservedConcurrentExecutions`) | Deploy via `sam build && sam deploy` after explicit approval |
| **Database Persistence** | **Implemented** (`DynamoDBRepository` with AWS SDK v3, single-table PK/SK + GSI1 + `TransactWriteCommand` dedup; `LocalJsonStore` preserved for local dev) | Seed initial `DEMO_COMPANIES` items into `TruLenseCoreTable` after stack creation |
| **Alarms & Budget Guardrails** | **Implemented** (`ReadErrorsAlarm`, `SubmitErrorsAlarm`, `ModerationErrorsAlarm` with optional `AlarmNotificationEmail` SNS email + `TruLenseMonthlyBudget`) | Provide `BudgetAlertEmail` (required in `prod`) and optional `AlarmNotificationEmail` at deploy time |
| **AI Analysis** | `MockAiAnalyzer` (local) & `BedrockAiAnalyzer` (`ConverseCommand`, disabled by default) | Enable via `EnableBedrock=true` + `AI_PROVIDER=bedrock` after verifying model access in `ap-southeast-1` |
| **Frontend Hosting & Headers** | **Prepared** (`amplify.yml` build config + `scripts/generate-amplify-headers.mjs` for exact CSP/HSTS/`DENY`/`nosniff`) | Connect Amplify branch build; generate/apply `customHttp.yml` from SAM outputs; update `CorsAllowedOrigin`, `CognitoCallbackUrl`, `CognitoLogoutUrl` with `https://<branch>.<app-id>.amplifyapp.com` |

## 2. Trust Boundaries

1. **Public Read Boundary (`GET /api/v1/companies*`):** Open without authentication; serves only sanitized public company claims, cached scores, and provenance-tagged evidence (`demo_sample` vs. `unverified`).
2. **Authenticated Write Boundary (`POST /api/v1/evidence`):** Protected by API Gateway `CognitoAuthorizer` in AWS and `CognitoJwtVerifier` in `AUTH_MODE=cognito`. Production (`NODE_ENV=production`) fails closed if `AUTH_MODE !== 'cognito'`.
3. **Untrusted Data & AI Boundary:** All user submissions and external texts are sanitized (`sanitizePlainText`), PII-redacted (`redactPii`), content-hash deduplicated, and isolated in `<untrusted_evidence>` XML tags. AI output is schema-validated and forbidden from emitting numeric scores.

## 3. Idempotent Demo-Company Seeding (Post-Deploy)

After `TruLenseCoreTable` is provisioned, seed the four `DEMO_COMPANIES` and their `demo_seed` insights safely without overwriting user-generated data or `evidenceSampleSize`:

```powershell
$env:TABLE_NAME="trulense-core-dev"
$env:AWS_REGION="ap-southeast-1"
npm.cmd run seed:aws
```

Every `PutCommand` uses `ConditionExpression: attribute_not_exists(PK)`, so re-running the command skips existing records.

## 4. Cost Estimate Methodology (`ap-southeast-1` — Singapore, No Free Tier Assumed)

> **Important:** Do not assume Free Tier eligibility or that an \$80 credit makes resources free. Estimates below are **not spending caps**; AWS Budgets alerts (`TruLenseMonthlyBudget` at 50%/80%/100% of \$50) are **notifications only**.

**Intended Region & MVP Usage Assumptions (`ap-southeast-1`):**
- **Traffic:** 50,000 public `GET` requests/month (~2 KB avg response) and 2,000 authenticated `POST /api/v1/evidence` requests/month (~2 KB payload/response), ~100 monthly active users (MAUs).
- **Storage & Logs:** <1 GB DynamoDB table data, ~50 MB/month CloudWatch Logs (7-day retention), 2 standard-resolution CloudWatch Alarms.
- **Frontend Hosting (AWS Amplify):** ~10 build minutes/month + ~1 GB/month CDN data transfer out.
- **Uncertainty:** Estimates scale with request volume, log verbosity, and stored evidence growth. Public traffic spikes or unthrottled retries can increase API Gateway, Lambda, DynamoDB, and data-transfer charges.

**One-Time Deployment Costs (Initial Setup):**
- **SAM deployment S3 artifact bucket/upload (<10 MB):** <\$0.01
- **Initial AWS Amplify build (~2 min at \$0.01/min):** ~\$0.02
- **Initial `seed:aws` DynamoDB writes (24 conditional `PutItem`s):** <\$0.01
- **Total One-Time:** **<\$0.05**

**Recurring Monthly Costs (`ap-southeast-1`, on-demand unit rates without Free Tier offset):**
1. **Amazon API Gateway (HTTP API):** 52,000 requests/month at \$1.00/million = **~\$0.05/month**.
2. **AWS Lambda (`arm64`, 256 MB, ~150 ms avg):** 52,000 invocations (\$0.20/million) + ~1,950 GB-seconds (\$0.0000133334/GB-s) = **~\$0.04/month**.
3. **Amazon DynamoDB (On-Demand `PAY_PER_REQUEST`, `ap-southeast-1`):**
   - Reads (~100k eventual-consistent RRU at ~\$0.1425/million): **~\$0.01/month**.
   - Writes (~2k standard WRU + ~6k transactional WRU at ~\$1.425/million): **~\$0.01/month**.
   - Storage (<1 GB at ~\$0.285/GB-month): **~\$0.29/month**.
   - **PITR (`prod` only, disabled in `dev`):** <1 GB at ~\$0.228/GB-month = **~\$0.23/month** (`prod` only).
4. **Amazon Cognito (`ap-southeast-1`, Essentials tier, no SMS MFA / Advanced Security):**
   - *Assuming Cognito's 10,000-MAU allowance:* 100 MAUs = **\$0.00/month**.
   - *Without relying on the 10,000-MAU allowance:* 100 MAUs at ~\$0.015/MAU = **~\$1.50/month**.
5. **Amazon CloudWatch (`ap-southeast-1`):** Log ingestion (~\$0.70/GB) + 7-day storage (~\$0.033/GB-month) = **<\$0.05/month**; 2 Alarms (\$0.10/alarm/month) = **\$0.20/month**.
6. **AWS Amplify Hosting (`ap-southeast-1`):** ~10 build min (\$0.01/min = \$0.10) + ~1 GB data transfer out (\$0.15/GB = \$0.15) + storage (<1 GB, \$0.023/GB-month) = **~\$0.27/month**.
7. **Data Transfer Out (API Gateway / Lambda, `ap-southeast-1`):** ~0.1 GB/month at ~\$0.12/GB = **~\$0.01/month**.
8. **AWS Budgets (`TruLenseMonthlyBudget`):** First 2 cost budgets = **\$0.00/month**.
9. **Amazon Bedrock (`EnableBedrock=false` by default):** **\$0.00/month** when disabled.

### 4.1 Amazon Bedrock Availability, IAM & Cost Estimate (`ap-southeast-1`, Verified 2026-11-28)

- **Regional Availability Verification (2026-11-28 via AWS Documentation MCP):**
  - `models-region-compatibility.html` and `model-card-amazon-nova-micro.html` list `ap-southeast-1` (Singapore) under **Nova Micro (`amazon.nova-micro-v1:0`)** Regional Availability (128K context, 10K max output).
  - The Nova Micro model card explicitly documents `us.amazon.nova-micro-v1:0` and `eu.amazon.nova-micro-v1:0` Geo inference IDs (`Global`: Not supported), while Bedrock APAC cross-region documentation also references `apac.amazon.nova-micro-v1:0`.
  - **Account-level verification blocker:** Actual account-level `ListInferenceProfiles` / `GetFoundationModel` access in `ap-southeast-1` cannot be verified without live AWS credentials. Both `BEDROCK_MODEL_ID` (default `apac.amazon.nova-micro-v1:0`, APAC cross-region inference profile) and `BEDROCK_REGION` (default `ap-southeast-1`) are configurable via environment variables; inference-profile support and account access for `apac.amazon.nova-micro-v1:0` remain unverified until checked against the live AWS account (`aws bedrock list-inference-profiles --region ap-southeast-1`).
- **Least-Privilege IAM & Guardrails:**
  - `infra/template.yaml` keeps `EnableBedrock: 'false'` by default (`AI_PROVIDER=mock`).
  - Only when `EnableBedrock=true` does `ReadCompaniesFunction` receive `bedrock:InvokeModel` scoped to `arn:aws:bedrock:ap-southeast-1::foundation-model/amazon.nova-micro-v1:0`, the account's `apac.amazon.nova-micro-v1:0` inference profile ARN, and APAC destination foundation-model ARNs (`ap-northeast-1`, `ap-northeast-2`, `ap-south-1`, `ap-southeast-2`). No wildcard `*` resources are granted.
- **Cost Assumptions (`amazon.nova-micro-v1:0` / `apac.amazon.nova-micro-v1:0`):**
  - Published APAC CRIS / reference rates: **~\$0.035–\$0.037 per 1M input tokens** and **~\$0.140–\$0.148 per 1M output tokens** (no Free Tier assumed).
  - **Per-Analysis / Extraction Budget:** Default `AI_MAX_INPUT_CHARS=10000` (~2,500 input tokens at ~4 chars/token) + ~400 system/claim prompt tokens = ~2,900 input tokens; default `AI_MAX_OUTPUT_TOKENS=800` (typical ~450 output tokens).
  - **Estimated Cost per Uncached Call:** `(2,900 / 1,000,000 * \$0.037) + (450 / 1,000,000 * \$0.148)` = **~\$0.000174 (~0.017¢) per call** (max ~\$0.00023 at full 800 output tokens).
  - **Monthly Usage Scenarios (with SHA-256 in-memory cache per Lambda container):**
    - *Low / MVP (500 uncached analyses/month, ~50% cache hit rate on 1,000 requests):* **~\$0.09/month**.
    - *Moderate (5,000 uncached analyses/month):* **~\$0.87/month**.
  - **Known Limitations & Data Residency:** In-memory SHA-256 caching resets on Lambda cold starts and is bounded to 100 entries per container; character-count truncation (~4 chars/token) is an approximation, not an exact model tokenizer. If `apac.amazon.nova-micro-v1:0` (APAC cross-region inference) is configured, prompts and outputs may be routed to destination APAC regions (`ap-northeast-1`, `ap-northeast-2`, `ap-south-1`, `ap-southeast-1`, `ap-southeast-2`); use in-region `amazon.nova-micro-v1:0` for single-region `ap-southeast-1` residency.

**Estimated Recurring Total (excluding AWS Free Tier on all other services):**
- *With Cognito 10,000-MAU allowance:* **~\$0.90–\$1.20/month (`dev`)** and **~\$1.15–\$1.45/month (`prod` with PITR)**.
- *Without Cognito 10,000-MAU allowance:* **~\$2.40–\$2.70/month (`dev`)** and **~\$2.65–\$2.95/month (`prod` with PITR)**.
- *Note:* These are estimates, not guaranteed maximum costs, and the \$80 AWS credit (\$50 planned max / \$30 emergency reserve) does not make services free.

## 5. Local & CI Validation Commands

```powershell
cfn-lint infra/template.yaml
sam validate --template-file infra/template.yaml --lint --region ap-southeast-1
sam build --template-file infra/template.yaml
cfn-guard validate --rules guardrails/trulense-wa.guard --data infra/template.yaml --show-summary fail
```

*(Note: `sam` and `cfn-lint` are not installed on this local Windows machine; `.github/workflows/ci.yml` runs `cfn-lint`, `sam validate --lint`, `cfn-guard`, and `sam build` automatically in CI without AWS credentials.)*

---

## 6. Reproducible Two-Stage Deployment Workflow (`ap-southeast-1`, Run Only With Explicit Approval)

> **Status:** Not executed (`$0.00` AWS spend). Distinguish **Local Verification** (`npm test`, `build:lambda`), **CI Verification** (GitHub Actions `verify` + `iac-validate`), **AWS Deployment** (`sam deploy` + Amplify), and **Live Smoke Testing** (`scripts/smoke-test-aws.mjs`).

### Check Account Lambda Concurrency Quota First
```powershell
aws lambda get-account-settings --region ap-southeast-1 --query "AccountLimit.{ConcurrentExecutions:ConcurrentExecutions,UnreservedConcurrentExecutions:UnreservedConcurrentExecutions}"
```
- **Reserved concurrency is disabled by default (`EnableReservedConcurrency=false`):** `infra/template.yaml` omits `ReservedConcurrentExecutions` on all three Lambda functions via `AWS::NoValue`, while API Gateway `ThrottlingRateLimit: 10` / `ThrottlingBurstLimit: 20` remains active.
- **Optional opt-in only:** Only set `EnableReservedConcurrency=true` after checking your account's available `ConcurrentExecutions` and `UnreservedConcurrentExecutions` quota above and confirming sufficient unreserved concurrency headroom remains (new or low-quota accounts—such as accounts with a concurrency quota of 10—should leave `EnableReservedConcurrency=false` unless quota has been raised).

### Stage A — Initial Development Backend Deployment (SAM)
1. Validate and build:
   ```powershell
   sam validate --template-file infra/template.yaml --lint --region ap-southeast-1
   sam build --template-file infra/template.yaml
   ```
2. Deploy `trulense-dev` with `EnableBedrock=false`, `EnableReservedConcurrency=false`, and initial `localhost` URLs:
   ```powershell
   sam deploy --stack-name trulense-dev --region ap-southeast-1 --capabilities CAPABILITY_IAM --resolve-s3 `
     --parameter-overrides EnvironmentName=dev CorsAllowedOrigin=http://localhost:5173 CognitoCallbackUrl=http://localhost:5173 CognitoLogoutUrl=http://localhost:5173 EnableReservedConcurrency=false BudgetAlertEmail=OWNER_EMAIL AlarmNotificationEmail=OWNER_EMAIL EnableBedrock=false
   ```
3. Retrieve CloudFormation outputs (`HttpApiUrl`, `UserPoolId`, `UserPoolClientId`, `CognitoHostedUiDomain`, `TableName`, `ModeratorsGroupName`).

### Stage B — Amplify Hosting, Exact CSP Headers & Final SAM Update
1. Create/connect the AWS Amplify Hosting app/branch (`amplify.yml`). Amplify branch URLs use the branch-specific format `https://<branch>.<app-id>.amplifyapp.com` (for the default `main` branch, `https://main.<app-id>.amplifyapp.com`). Not every Amplify app uses `main`—substitute your actual deployed `<branch>` and `<app-id>`.
   - Note on auth paths: `src/services/authService.ts` (`resolveRedirectUri`) and `src/App.tsx` (`handleCognitoCallback`) handle the Cognito PKCE callback and sign-out at the root origin (no `/callback` or `/logout` subpath), so use the exact root branch URL `https://<branch>.<app-id>.amplifyapp.com` consistently for `VITE_COGNITO_REDIRECT_URI`, `CorsAllowedOrigin`, `CognitoCallbackUrl`, `CognitoLogoutUrl`, and smoke tests.
   - Set frontend env vars:
     - `VITE_DATA_MODE=api`
     - `VITE_API_BASE_URL=<HttpApiUrl>`
     - `VITE_COGNITO_DOMAIN=<CognitoHostedUiDomain>` *(hostname only, no `https://`)*
     - `VITE_COGNITO_CLIENT_ID=<UserPoolClientId>`
     - `VITE_COGNITO_REDIRECT_URI=https://<branch>.<app-id>.amplifyapp.com` *(e.g. `https://main.<app-id>.amplifyapp.com`)*
2. Generate exact non-wildcard CSP headers (`customHttp.yml`) from SAM outputs and apply them to Amplify (`amplify.yml` intentionally does not define static `customHeaders` so it never conflicts with the generated `connect-src` origins):
   ```powershell
   node scripts/generate-amplify-headers.mjs --api-url "<HttpApiUrl>" --cognito-domain "<CognitoHostedUiDomain>" --region ap-southeast-1 --out-yaml customHttp.yml
   aws amplify update-app --app-id "<AMPLIFY_APP_ID>" --region ap-southeast-1 --custom-headers (Get-Content customHttp.yml -Raw)
   ```
   *(Verify in browser DevTools → Network → `index.html` response headers on `https://<branch>.<app-id>.amplifyapp.com` that `Content-Security-Policy` lists only `'self'` plus the exact `execute-api`, `auth.*.amazoncognito.com`, and `cognito-idp` origins with no `*` wildcards.)*
3. Update SAM parameters to replace `localhost` with the exact Amplify branch `https://` origin (`https://<branch>.<app-id>.amplifyapp.com`):
   ```powershell
   sam deploy --stack-name trulense-dev --region ap-southeast-1 --capabilities CAPABILITY_IAM --resolve-s3 `
     --parameter-overrides EnvironmentName=dev CorsAllowedOrigin=https://<branch>.<app-id>.amplifyapp.com CognitoCallbackUrl=https://<branch>.<app-id>.amplifyapp.com CognitoLogoutUrl=https://<branch>.<app-id>.amplifyapp.com EnableReservedConcurrency=false BudgetAlertEmail=OWNER_EMAIL AlarmNotificationEmail=OWNER_EMAIL EnableBedrock=false
   ```
4. Seed DynamoDB idempotently (`seedDemoData.ts` requires `dynamodb:PutItem` with `ConditionExpression: attribute_not_exists(PK)`):
   ```powershell
   $env:TABLE_NAME="<TableName>"; $env:AWS_REGION="ap-southeast-1"; npm.cmd run seed:aws
   ```
5. **Create Cognito moderator account(s) and add to `moderators` group:**
   > **Important:** Creating `TruLenseModeratorsGroup` (`moderators`) in SAM does **not** automatically make the stack owner a moderator. Ordinary authenticated contributors receive `403 Forbidden` on moderation endpoints (`GET /api/v1/moderation/evidence` and `POST /api/v1/moderation/evidence/{companyId}/{evidenceId}/decision`).
   - Required SAM output: `UserPoolId` (and `ModeratorsGroupName`, which is `moderators`).
   - Required IAM permissions for the operator running AWS CLI: `cognito-idp:AdminAddUserToGroup` and `cognito-idp:AdminListGroupsForUser` on the User Pool ARN.
   ```powershell
   aws cognito-idp admin-add-user-to-group --user-pool-id "<UserPoolId>" --username "<USER>" --group-name moderators --region ap-southeast-1
   # Verify group membership:
   aws cognito-idp admin-list-groups-for-user --user-pool-id "<UserPoolId>" --username "<USER>" --region ap-southeast-1
   ```
   - **Obtaining a moderator JWT for smoke testing:** Sign in as `<USER>` via the Amplify app's Cognito Hosted UI PKCE flow and copy `accessToken` from browser `sessionStorage.getItem('trulense.cognito.session')`, or use `aws cognito-idp initiate-auth` (if `ALLOW_USER_PASSWORD_AUTH` is temporarily used) to obtain an `AccessToken` containing `"cognito:groups": ["moderators"]`.
6. Run live end-to-end smoke tests (not run until deployed):
   ```powershell
   $env:API_BASE_URL="<HttpApiUrl>"
   $env:USER_BEARER_TOKEN="<CONTRIBUTOR_ACCESS_TOKEN>"
   $env:MODERATOR_BEARER_TOKEN="<MODERATOR_ACCESS_TOKEN>"
   $env:COGNITO_DOMAIN="<CognitoHostedUiDomain>"
   $env:COGNITO_CLIENT_ID="<UserPoolClientId>"
   $env:AMPLIFY_ORIGIN="https://<branch>.<app-id>.amplifyapp.com"
   node scripts/smoke-test-aws.mjs
   ```
