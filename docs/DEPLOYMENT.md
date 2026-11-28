# Deployment Readiness & Security Guide — trulense (Phase 3A)

> **Status:** AWS integrations implemented in code & SAM template — **NOT DEPLOYED**. No AWS resources have been provisioned.

## 1. Implemented vs. Planned AWS Integration

| Component | Current Status (Phase 3A) | Planned for Deployment / Phase 4 |
| :--- | :--- | :--- |
| **Cognito RS256 JWT Verification** | **Implemented** (`CognitoJwtVerifier` using `node:crypto` + JWKS caching/rotation) | Wire `CognitoUserPool` outputs to `COGNITO_ISSUER` & `COGNITO_CLIENT_ID` |
| **Lambda Handler Entry Points** | **Implemented** (`readHandler.ts`, `submitHandler.ts` wired to `DynamoDBRepository` + `esbuild` bundling) | Deploy via `sam build && sam deploy` after explicit approval |
| **Database Persistence** | **Implemented** (`DynamoDBRepository` with AWS SDK v3, single-table PK/SK + GSI1 + `TransactWriteCommand` dedup; `LocalJsonStore` preserved for local dev) | Seed initial `DEMO_COMPANIES` items into `TruLenseCoreTable` after stack creation |
| **AI Analysis** | **Mocked** (`MockAiAnalyzer` with char-budget & SHA-256 cache) | Implement `BedrockAiAnalyzer` (`amazon.nova-micro-v1:0`) in Phase 4 |
| **Frontend Hosting & Headers** | **Prepared** (`amplify.yml` with CSP, HSTS, `DENY`, `nosniff`) | Connect Amplify branch build (manual/main-only) |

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
9. **Amazon Bedrock (Phase 4, NOT enabled):** **\$0.00/month**.

**Estimated Recurring Total (excluding AWS Free Tier on all other services):**
- *With Cognito 10,000-MAU allowance:* **~\$0.90–\$1.20/month (`dev`)** and **~\$1.15–\$1.45/month (`prod` with PITR)**.
- *Without Cognito 10,000-MAU allowance:* **~\$2.40–\$2.70/month (`dev`)** and **~\$2.65–\$2.95/month (`prod` with PITR)**.
- *Note:* These are estimates, not guaranteed maximum costs, and the \$80 AWS credit (\$50 planned max / \$30 emergency reserve) does not make services free.

## 5. Local & CI Validation Commands

```powershell
cfn-lint infra/template.yaml
sam validate --template-file infra/template.yaml --lint --region ap-southeast-1
sam build --template-file infra/template.yaml
```

*(Note: `sam` and `cfn-lint` are not installed on this local Windows machine; `.github/workflows/ci.yml` runs `cfn-lint`, `sam validate --lint`, and `sam build` automatically in CI without AWS credentials.)*
