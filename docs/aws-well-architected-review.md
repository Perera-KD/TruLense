# Well-Architected Review: TruLense

> **Classification: CONFIDENTIAL** — This report contains sensitive infrastructure details, AWS resource identifiers, and unremediated security findings. Restrict distribution to authorized personnel. Do not post to broadly visible channels or ticketing systems without explicit approval.

> **PARTIAL REVIEW** — 15 core best-practice detail pages read in full via `aws___read_documentation` (`mcp_read`) alongside full live framework TOC discovery (`toc-contents.json`) and live read-only AWS account inspection (`685217148407`, `ap-southeast-1`).

---

## Coverage Audit

- **Review Date:** 2026-11-30
- **Review Status:** PARTIAL (bounded to 15 high-priority BP detail pages + full live TOC capability structure)
- **Live Framework Index:** `https://docs.aws.amazon.com/wellarchitected/latest/framework/toc-contents.json` (`total_length: 34791`, retrieved via `aws___read_documentation`)
- **BP pages read:** 15 in scope via `mcp_read` (`SEC02-BP02`, `SEC03-BP01`, `SEC04-BP01`, `SEC05-BP03`, `SEC08-BP02`, `OPS01-BP04`, `OPS06-BP01`, `REL05-BP02`, `REL09-BP03`, `REL10-BP01`, `COST01-BP01`, `COST02-BP01`, `PERF02-BP01`, `SUS02-BP01`, `FND05-BP03`); remaining BPs evaluated at capability/evidence level or marked `Cannot Determine`.
- **Cloud Foundations:** In scope as an independent scorecard row (excluded from Overall Maturity; org-level BPs marked `Cannot Determine` where account `685217148407` has no AWS Organization).
- **Read Proof:** Agent-checked, not machine-verified.
- **Review Integrity:** `no embedded instructions found` in scanned workload files (`infra/template.yaml`, `infra/iam/*`, `guardrails/trulense-wa.guard`, `.github/workflows/ci.yml`, `amplify.yml`, `.env.example`, `server/infrastructure/aws/*`).
- **AWS Read-Only Inspection Scope:** Account `685217148407`, region `ap-southeast-1`, profile `trulense-deployer`. No IAM policies, users, keys, or AWS resources were modified.

---

## Executive Summary

- **Date:** 2026-11-30
- **Workload:** TruLense (Serverless ESG/Claims Evidence & Verification Platform)
- **Business Criticality:** Standard (Demo / Hackathon MVP with strict < \$10–\$50 cost ceiling)
- **Lens Applied:** General (AWS Well-Architected Framework)
- **Packages & Artifacts Analyzed:** `infra/template.yaml`, `infra/samconfig.toml.example`, `infra/iam/*.json`, `guardrails/trulense-wa.guard`, `.github/workflows/ci.yml`, `amplify.yml`, `.env.example`, `package.json`, `server/infrastructure/aws/{readHandler,submitHandler,moderationHandler}.ts`, `server/__tests__/deploymentBlockers.test.ts`
- **Findings:** **2 Critical**, **4 High**, **4 Medium**, **2 Low**
- **Overall Maturity:** **3 / 5 (provisional)** — Strong serverless IaC architecture, preventive `cfn-guard` CI gates, least-privilege Lambda execution roles with `TruLenseLambdaPermissionsBoundary` enforced live, and cost-conscious defaults (`PAY_PER_REQUEST`, `arm64`, `EnableBedrock=false`), offset by critical deployer identity exposure (`AdministratorAccess` + no MFA on `trulense-deployer`), missing CloudTrail/API WAF/X-Ray, and un-wired alarm notifications.

---

## Architecture Overview

TruLense is a serverless web application deployed in `ap-southeast-1` (Singapore) using AWS SAM (`trulense-dev`), backed by API Gateway HTTP API v2, three Node.js 22 (`arm64`) Lambda functions, a single-table DynamoDB store (`trulense-core-dev`), and Amazon Cognito (`trulense-users-dev`). The React/Vite frontend is prepared for Amplify Hosting (`amplify.yml`) but is not yet deployed to Amplify.

```plantuml
@startuml
title TruLense Architecture (ap-southeast-1)

actor "User / Moderator" as User
cloud "Frontend (Vite/React)\n[Not yet on Amplify]" as Frontend

package "AWS Account 685217148407 (ap-southeast-1)" {
  component "Amazon Cognito\ntrulense-users-dev\n(JWT + moderators group)" as Cognito
  component "API Gateway HTTP API\nTruLenseHttpApi (qtbbtr98k9)\nStage: v1 | Throttle: 10/20" as HttpApi

  package "AWS Lambda (nodejs22.x, arm64, 256MB)" {
    component "ReadCompaniesFunction\n(Public GET + Auth POST)" as ReadFn
    component "SubmitEvidenceFunction\n(Cognito JWT Required)" as SubmitFn
    component "ModerateEvidenceFunction\n(moderators Group Required)" as ModFn
  }

  database "Amazon DynamoDB\ntrulense-core-dev\n(PAY_PER_REQUEST, SSE, GSI1)" as DDB
  component "CloudWatch Logs & Alarms\n(7d retention, 3 Error Alarms)" as CW
  component "AWS Budgets\n($0.50 & $5.00 alerts)" as Budgets
}

User --> Frontend
Frontend --> Cognito : OAuth2 Code + PKCE
Frontend --> HttpApi : HTTPS + Bearer JWT
HttpApi --> ReadFn
HttpApi --> SubmitFn : CognitoAuthorizer
HttpApi --> ModFn : CognitoAuthorizer
ReadFn --> DDB : GetItem, Query
SubmitFn --> DDB : GetItem, PutItem, UpdateItem
ModFn --> DDB : GetItem, Query, UpdateItem
ReadFn --> CW
SubmitFn --> CW
ModFn --> CW
@enduml
```

---

## Deployment & Implementation Verification Matrix

| Control / Component | Status Category | Evidence |
| --- | --- | --- |
| SAM Backend Stack (`trulense-dev`, `aws-sam-cli-managed-default`) | **Actually deployed and verified in AWS** | `cloudformation list-stacks` (`CREATE_COMPLETE` in `ap-southeast-1`) |
| DynamoDB `trulense-core-dev` (`PAY_PER_REQUEST`, SSE, `GSI1`) | **Actually deployed and verified in AWS** | `dynamodb list-tables`; `infra/template.yaml#L126-L162` |
| 3 Lambda Functions (`nodejs22.x`, `arm64`, `ENABLE_BEDROCK=false`) | **Actually deployed and verified in AWS** | `lambda list-functions`; `infra/template.yaml#L108-L122` |
| `TruLenseLambdaPermissionsBoundary` attached to all 3 Lambda roles | **Actually deployed and verified in AWS** | `iam get-policy` (`PermissionsBoundaryUsageCount: 3`); `iam get-role` |
| Cognito User Pool `trulense-users-dev` (`ap-southeast-1_NfdKrn18W`) | **Actually deployed and verified in AWS** | `cognito-idp list-user-pools` |
| API Gateway HTTP API `qtbbtr98k9` (`v1`, throttling 10/20, CORS `localhost:5173`) | **Actually deployed and verified in AWS** | `apigatewayv2 get-apis` |
| 3 CloudWatch Lambda Error Alarms (`OK` state) | **Partially implemented** | Deployed in AWS (`cloudwatch describe-alarms`), but `AlarmActions: []` (no SNS notifications wired) |
| AWS Budgets (`KDP_M_Budget` \$0.50, `TruLense-Hackathon-Budget` \$5.00) | **Actually deployed and verified in AWS** | `budgets describe-budgets` (`$0.00` actual/forecasted spend) |
| Preventive CI Guardrails (`cfn-guard`, `cfn-lint`, `sam validate`, `vitest`) | **Implemented locally** | `.github/workflows/ci.yml`, `guardrails/trulense-wa.guard` |
| `TruLenseSamDeployerRole` + MFA trust + scoped deployer policy | **Implemented locally** | `infra/iam/{trust-policy,deployer-policy,user-assume-policy}.json` exist locally, but `iam get-role` returned `NoSuchEntity` in AWS |
| Amplify Frontend Hosting & Dynamic CSP Headers | **Partially implemented** | `amplify.yml` & `scripts/generate-amplify-headers.mjs` ready locally; `amplify list-apps` returned `apps: []` in AWS |
| MFA on `trulense-deployer` & removal of `AdministratorAccess` | **Not implemented** | `iam list-mfa-devices` returned `[]`; `AdministratorAccess` still attached + `AdministratorAccess` boundary |
| AWS CloudTrail audit trail | **Not implemented** | `cloudtrail describe-trails` returned `trailList: []` |
| AWS WAF / CloudFront / X-Ray Tracing / DynamoDB PITR (`dev`) | **Not implemented** | `TracingConfig.Mode: PassThrough`; no WAF; PITR disabled in `dev` (`infra/template.yaml#L134`) |
| DynamoDB `trulense-core-dev` demo seed data & Root MFA / Billing Contacts | **Unable to verify** | Data-plane table items and AWS account root settings were not queried in this read-only audit |

---

## Pillar Scorecard

| Pillar | Score (1-5) | Capabilities Assessed | Key Strength | Key Gap |
| --- | --- | --- | --- | --- |
| **Operational Excellence** | 3 (provisional) | 7/7 (2 BP pages read) | Automated CI (`ci.yml`) with `cfn-lint`, `sam validate`, `cfn-guard`, and unit tests | No X-Ray tracing (`PassThrough`); CloudWatch alarms have `AlarmActions: []` |
| **Security** | 2 (provisional) | 11/11 (5 BP pages read) | Scoped Lambda roles with `TruLenseLambdaPermissionsBoundary` enforced live; Cognito JWT + `moderators` group checks | `trulense-deployer` has `AdministratorAccess` without MFA + long-lived key; no CloudTrail or WAF |
| **Reliability** | 3 (provisional) | 13/13 (3 BP pages read) | Serverless Multi-AZ managed services (Lambda, DynamoDB, HTTP API); API throttling (`10/20`) | PITR disabled in `dev`; Lambda `ReservedConcurrentExecutions` disabled (`EnableReservedConcurrency=false`) |
| **Performance Efficiency** | 4 (provisional) | 5/5 (1 BP page read) | `arm64` Graviton2 Lambdas (`nodejs22.x`), single-table DynamoDB with `GSI1`, zero `Scan` queries | No response caching layer (appropriate for current demo scale) |
| **Cost Optimization** | 5 (provisional) | 10/10 (2 BP pages read) | `PAY_PER_REQUEST`, `EnableBedrock=false`, 7-day log retention, `Project`/`Environment` tags, \$0.50 & \$5.00 budgets | No automated lifecycle cleanup for SAM S3 deployment artifacts |
| **Sustainability** | 4 (provisional) | 4/4 (1 BP page read) | Serverless scale-to-zero compute (`arm64`) and 7-day log expiration | No explicit sustainability KPIs (expected for MVP) |
| **Cloud Foundations** *(not in overall maturity)* | `not scored` | 7/7 (1 BP page read) | Standalone account with active Budgets | Single-account setup; no AWS Organizations, SCPs, or CloudTrail (`trailList: []`) |

---

## Critical and High Risk Findings

### F-01 | Critical | Security (`SEC02-BP02`, `SEC03-BP01`)
**Title:** Deployer IAM User (`trulense-deployer`) Retains Unrestricted `AdministratorAccess`, No MFA, and Long-Lived Access Key
- **Impact / Likelihood:** Impact Severe, Likelihood High
- **Quoted BP Guidance (`SEC02-BP02`):** *"Long-term credentials persist until someone removes them, which gives an unauthorized party durable access if the credentials are inadvertently disclosed."*
- **Evidence:** `iam list-attached-user-policies` (`AdministratorAccess` + `AdministratorAccess` boundary); `iam list-mfa-devices` (`[]`); `iam list-access-keys` (`[REDACTED_ACTIVE_KEY_ID]` Active, `[REDACTED_INACTIVE_KEY_ID]` Inactive); `iam get-role --role-name TruLenseSamDeployerRole` (`NoSuchEntity`).
- **Risk:** Compromise of `[REDACTED_ACTIVE_KEY_ID]` or the un-MFA'd console password grants full AWS account takeover and unrestricted spend beyond the \$5 budget.
- **Recommendation:** Enable MFA on `trulense-deployer`, create `TruLenseSamDeployerRole` in AWS from `infra/iam/{trust-policy,deployer-policy}.json`, replace `AdministratorAccess` on `trulense-deployer` with `infra/iam/user-assume-policy.json`, delete inactive key `[REDACTED_INACTIVE_KEY_ID]`, and migrate to short-lived credentials.
- **Effort:** Low | **AWS Services:** AWS IAM, AWS STS

### F-02 | Critical | Security (`SEC04-BP01`, `FND05-BP03`)
**Title:** No AWS CloudTrail Trail Configured in Account `685217148407`
- **Impact / Likelihood:** Impact Severe, Likelihood High
- **Quoted BP Guidance (`SEC04-BP01`):** *"CloudTrail's event history holds only 90 days of management events, so create an organization trail that covers every account and Region and delivers a durable record for investigations and audit."*
- **Evidence:** `aws cloudtrail describe-trails --region ap-southeast-1` returned `{"trailList": []}`.
- **Risk:** No durable, tamper-evident audit log exists for IAM changes, API calls, or security incident investigation beyond the 90-day console event history.
- **Recommendation:** Create a single-account management-event CloudTrail trail (first management trail is free for S3 delivery; pay only minimal S3 storage with lifecycle retention and SSE-KMS/SSE-S3 + Block Public Access).
- **Effort:** Low | **AWS Services:** AWS CloudTrail, Amazon S3

### F-03 | High (Remediated — Implemented & Permission-Verified) | Security (`SEC03-BP01`)
**Title:** `infra/iam/lambda-boundary.json` Policy Drift vs. Deployed `TruLenseLambdaPermissionsBoundary` and Missing `GSI1` Index ARN
- **Status:** **Implemented and end-to-end verified (2026-11-30)** *(F-01 and F-02 remain open).*
- **Impact / Likelihood (Original):** Impact Moderate, Likelihood High
- **Quoted BP Guidance (`SEC03-BP01`):** *"Defining roles and policies through AWS CloudFormation or the AWS CDK puts every permission change under review and version control."*
- **Original Evidence:** `infra/iam/lambda-boundary.json` originally specified only `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-*` (without `/index/GSI1`). In DynamoDB IAM, `dynamodb:Query` on `GSI1` requires `table/trulense-core-*/index/GSI1`, and `ModerateEvidenceFunction` also omitted the `GSI1` ARN in `infra/template.yaml`.
- **Original Risk:** `Query` calls against `GSI1` in `ReadCompaniesFunction` and `ModerateEvidenceFunction` would fail with `AccessDeniedException` at runtime.
- **Remediation & Verification Evidence (2026-11-30):**
  - Updated `infra/iam/lambda-boundary.json` and deployed `TruLenseLambdaPermissionsBoundary` default version **`v3`**, whose `TruLenseDynamoDBRuntime` statement includes both `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-*` and `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-*/index/GSI1`.
  - Updated `ModerateEvidenceFunction` in `infra/template.yaml` to include `!Sub ${TruLenseCoreTable.Arn}/index/GSI1`.
  - CloudFormation stack `trulense-dev` deployment completed successfully on `2026-11-30`.
  - `aws iam simulate-principal-policy` returned `allowed` for `dynamodb:Query` against `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-dev/index/GSI1`.
  - Public companies API (`GET /api/v1/companies`) returned **HTTP 200** after deployment.
  - Authenticated contributor submission and moderator approval were successfully tested end-to-end against Cognito (`trulense-users-dev`) and `trulense-dev`: the approved synthetic test record persisted in DynamoDB, appeared in the company's evidence records, and did not change the deterministic demo Promise Gap Score (synthetic test data remains distinct from genuine customer evidence).
- **Effort:** Low | **AWS Services:** AWS IAM, Amazon DynamoDB

### F-04 | High | Operational Excellence (`OPS06-BP01`)
**Title:** Deployed CloudWatch Lambda Error Alarms Have No Notification Actions (`AlarmActions: []`)
- **Impact / Likelihood:** Impact Moderate, Likelihood High
- **Quoted BP Guidance (`OPS06-BP01`):** *"Send notifications with real-time processing and alarming"* / actionable alerts routed to owners.
- **Evidence:** `aws cloudwatch describe-alarms` shows `trulense-read-errors-dev`, `trulense-submit-errors-dev`, and `trulense-moderation-errors-dev` all have `"AlarmActions": []` (`AlarmNotificationEmail` was omitted during deploy).
- **Risk:** Production or demo Lambda failures will silently accumulate in CloudWatch without alerting the operator.
- **Recommendation:** Supply `AlarmNotificationEmail` on next `sam deploy` (or attach an encrypted SNS topic) so `AlarmActions` delivers error notifications.
- **Effort:** Low | **AWS Services:** Amazon CloudWatch, Amazon SNS

### F-05 | High | Reliability (`REL09-BP03`)
**Title:** DynamoDB Point-in-Time Recovery (PITR) Disabled in `dev` Stack
- **Impact / Likelihood:** Impact Severe, Likelihood Low
- **Quoted BP Guidance (`REL09-BP03`):** *"Perform data backup automatically"* to protect against accidental writes or corruption.
- **Evidence:** `infra/template.yaml#L134` (`PointInTimeRecoveryEnabled: !If [IsProd, true, false]`); `trulense-core-dev` is deployed with `EnvironmentName=dev`.
- **Risk:** Accidental overwrites or bad mutations in `trulense-core-dev` cannot be restored to a prior point in time.
- **Recommendation:** Acceptable for disposable demo data (`$0` cost), but enable PITR before storing any non-reproducible user/demo data or promoting to `prod`.
- **Effort:** Low | **AWS Services:** Amazon DynamoDB

### F-06 | High | Security (`SEC05-BP03`)
**Title:** Public HTTP API (`qtbbtr98k9`) Lacks AWS WAF Protection and Uses `localhost` CORS Origin
- **Impact / Likelihood:** Impact Moderate, Likelihood High
- **Quoted BP Guidance (`SEC05-BP03`):** *"Web-facing components need protection tuned to HTTP-based threats. A web application firewall inspects HTTP and HTTPS requests..."*
- **Evidence:** `apigatewayv2 get-apis` shows `https://qtbbtr98k9.execute-api.ap-southeast-1.amazonaws.com` with `AllowOrigins: ["http://localhost:5173"]`; `infra/template.yaml#L231-L258` defines `AWS::Serverless::HttpApi` with no WAF/CloudFront in front. (Note: AWS WAF attaches directly to REST API or CloudFront, not HTTP API v2 directly.)
- **Risk:** Public endpoints are exposed without L7 WAF rule filtering, and `localhost:5173` CORS will block a hosted Amplify frontend origin until updated.
- **Recommendation:** Update `CorsAllowedOrigin` to the Amplify `https://` domain when frontend is deployed; for production, place CloudFront + AWS WAF in front of the HTTP API.
- **Effort:** Medium | **AWS Services:** Amazon API Gateway, Amazon CloudFront, AWS WAF

---

## Medium Risk Findings

1. **F-07 | Medium | Operational Excellence (`OPS01-BP04`) — No Distributed Tracing (`TracingConfig.Mode: PassThrough`):**
   *Impact Moderate, Likelihood Medium.* Deployed Lambdas have `TracingConfig: { Mode: "PassThrough" }` (`lambda list-functions`). Enable `Tracing: Active` (X-Ray) in `Globals.Function` for end-to-end request tracing across API Gateway → Lambda → DynamoDB (within X-Ray Free Tier of 100k traces/month).
2. **F-08 | Medium | Reliability (`REL05-BP02`) — Lambda `ReservedConcurrentExecutions` Disabled in `dev`:**
   *Impact Moderate, Likelihood Medium.* `EnableReservedConcurrency=false` in `samconfig.toml.example` and deployed Lambdas, relying solely on API Gateway stage throttling (`10 req/s`, `20 burst`). Verify account concurrency quota and enable `EnableReservedConcurrency=true` for production.
3. **F-09 | Medium | Security (`SEC11-BP03` / `SEC01-BP05`) — Frontend Not Yet Deployed to Amplify with Dynamic CSP:**
   *Impact Moderate, Likelihood Medium.* `amplify list-apps` returned `[]`; `scripts/generate-amplify-headers.mjs` and `amplify.yml` are ready locally but unverified against a live Amplify deployment.
4. **F-10 | Medium | Operational Excellence (`OPS03-BP04`) — No Automated CD Pipeline for SAM Deploy:**
   *Impact Moderate, Likelihood Medium.* `.github/workflows/ci.yml` validates and builds (`iac-validate`), but deployment is manual via local `sam deploy`. For production, use GitHub Actions OIDC assuming `TruLenseSamDeployerRole`.

---

## Low Risk Findings

| ID | Pillar | Title | Recommendation |
| --- | --- | --- | --- |
| **F-11** | Cost Optimization (`COST03-BP02`) | No S3 lifecycle rule on SAM artifact bucket (`aws-sam-cli-managed-default`) | Add a 30-day expiration lifecycle rule on old SAM deployment zips. |
| **F-12** | Reliability (`REL10-BP01`) | Single-region deployment (`ap-southeast-1`) | Appropriate for demo/standard criticality; document RTO/RPO before `prod`. |

---

## Cross-Pillar Trade-offs

- **Cost vs. Reliability (`REL09-BP03` / `REL05-BP02` vs. `COST05`):** Disabling DynamoDB PITR in `dev` and omitting CloudFront + AWS WAF keeps monthly spend near `\$0` (within the `\$5` budget), at the expense of point-in-time recovery and L7 WAF filtering.
- **Security vs. Operational Simplicity (`SEC02-BP02` vs. `OPS03`):** Migrating `trulense-deployer` to `TruLenseSamDeployerRole` with MFA adds one MFA prompt per session but eliminates permanent `AdministratorAccess` exposure.

---

## Prioritize Improvements — Eisenhower Matrix

| Quadrant | Action | Findings |
| --- | --- | --- |
| **Do First** (High Importance, Low Effort) | Implement immediately | **F-01**, **F-02**, **F-03**, **F-04** |
| **Plan** (High Importance, High Effort) | Schedule in roadmap | **F-06**, **F-09**, **F-10** |
| **Delegate** (Low Importance, Low Effort) | Batch together | **F-05**, **F-07**, **F-08**, **F-11** |
| **Defer** (Low Importance, High Effort) | Revisit next iteration | **F-12** |

### Prioritized Remediation Plan (Quick Wins — "Do First")

| Finding | Action | SMART Goal | Owner | Effort |
| --- | --- | --- | --- | --- |
| **F-01** | Enable MFA on `trulense-deployer`, create `TruLenseSamDeployerRole`, remove `AdministratorAccess` & inactive key | Complete role migration and verify `sts get-caller-identity` with MFA within 1 day | Account Owner | Low |
| **F-02** | Enable a single-account CloudTrail management-event trail in `ap-southeast-1` | Trail active with S3 Block Public Access and log validation enabled within 1 day | Account Owner | Low |
| **F-03** | *(Completed 2026-11-30)* Added `/index/GSI1` ARN to `lambda-boundary.json` (`v3`) and `ModerateEvidenceFunction`, deployed `trulense-dev`, simulated `dynamodb:Query` (`allowed`), verified public companies API HTTP 200, and completed contributor + moderator E2E verification | Implemented & E2E verified (synthetic test record persisted without changing deterministic demo score) | Developer | Low |
| **F-04** | Wire `AlarmNotificationEmail` to SNS for the 3 Lambda Error alarms | Receive test alarm confirmation email within 1 day | Developer | Low |

---

## Next Steps

1. **Harden `trulense-deployer` (F-01 — Open):** Enable MFA, deploy `TruLenseSamDeployerRole` from `infra/iam/`, switch `trulense-deployer` to `user-assume-policy.json`, and delete inactive key `[REDACTED_INACTIVE_KEY_ID]`.
2. **Enable CloudTrail (F-02 — Open):** Turn on a management-event CloudTrail trail for durable API auditing.
3. **F-03 (Completed 2026-11-30):** `TruLenseLambdaPermissionsBoundary` (`v3`) and `ModerateEvidenceFunction` now include `/index/GSI1`; `simulate-principal-policy` returned `allowed`, public companies API returned HTTP 200, and authenticated contributor submission + moderator approval succeeded end-to-end (approved synthetic record persisted in DynamoDB and appeared in company evidence without altering the deterministic demo score).
4. **Wire Alarm Notifications (F-04):** Set `AlarmNotificationEmail` so `trulense-*-errors-dev` alarms notify an operator.
5. **Deploy Frontend to Amplify (F-09 / F-06):** Deploy `dist/` with `VITE_API_BASE_URL=https://qtbbtr98k9.execute-api.ap-southeast-1.amazonaws.com/v1`, generate CSP headers, and update `CorsAllowedOrigin`.
