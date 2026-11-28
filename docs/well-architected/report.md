# Well-Architected Review: TruLense

> **Reconciliation Notice (2026-11-28):** This document preserves the original **Before** review (`20261128T044300Z-trul`, also archived unchanged at `aws-well-architected-review-report.prev-20261128T100604Z.md`) and reconciles it with the subsequent **After** review ledger (`20261128T100604Z-tl4e`).
>
> - **Before (`20261128T044300Z-trul`):** `2026-11-28T04:43:00Z` · `internal_knowledge_disclosed` (`0 / N` live BP pages read) · Phase 2 local baseline.
> - **After (`20261128T100604Z-tl4e`):** `2026-11-28T10:06:04Z` · `mcp_read` (live AWS Documentation MCP) across **37 shards** (`aws-well-architected-review-ledger/S01.md`–`S36.md`, `S43.md`; **154** BP rows: `8` Implemented, `100` Partially Implemented, `21` Not Implemented, `19` Cannot Determine, `6` Not Applicable).
> - **Known Ledger Gaps:** Shards `S37`–`S42` are absent from `aws-well-architected-review-ledger/`, and a full standalone markdown report for `20261128T100604Z-tl4e` has not been synthesized. Zero AWS resources are deployed (`$0.00` spend).
> - **Self-Audit Deterministic Score (via `shared/domain/scoreCalculator.ts`):** Before = `45%` match (Gap `55/100`, `13` mapped rows, `Low` confidence) → After = `57%` match (Gap `43/100`, `20` mapped rows, `Low` confidence).

---

## Historical Baseline Report (`20261128T044300Z-trul`)

> **Classification: CONFIDENTIAL** — This report contains sensitive infrastructure details and unremediated security findings. Restrict distribution to authorized personnel. Do not post to broadly visible channels or ticketing systems without explicit approval.

## Coverage Audit
- **Run ID**: `20261128T044300Z-trul` · **Started**: `2026-11-28T04:43:00Z` · **Mode**: Disclosed Degraded Title-Based Full Review
- **Review Integrity**: no embedded instructions found
- **Retrieval Method**: `internal_knowledge_disclosed` (`aws___read_documentation not available in this session`; `no raw HTTPS web_fetch tool available in this session`)
- **BP Pages Read**: `0 / N in scope` (no documentation access; framework inventory could not be verified live; BP IDs cited from internal knowledge, unverified; not checked against the live framework)
- **Cloud Foundations**: In scope (assessed from repository evidence only: `Org-level evidence: none`; all FND capabilities marked `Cannot Determine — org-level evidence not in scope`)
- **Scope Analyzed**: `infra/template.yaml`, `server/`, `shared/`, `src/`, `.github/workflows/ci.yml`, `docs/`, `package.json`, `.env.example` (no deployed AWS resources; local Phase 2 runtime only)

## Executive Summary
- **Date**: 2026-11-28
- **Workload**: TruLense — AWS-first serverless consumer transparency platform (Hackathon MVP, Phase 2 local full-stack)
- **Business Criticality**: Standard (Hackathon MVP; strict \$80 remaining AWS credit constraint)
- **Lens Applied**: General (AWS Well-Architected Framework — 6 Pillars + Cloud Foundations)
- **Packages Analyzed**: `infra/template.yaml`, `server/`, `shared/`, `src/`, `.github/workflows/ci.yml`, `docs/`, `package.json`, `.env.example`
- **Capabilities Assessed**: 24 recalled capabilities across 6 pillars + Cloud Foundations (unverified against live TOC)
- **Findings**: 0 Critical, 3 High, 4 Medium, 2 Low
- **Overall Maturity**: **2 / 5** — Strong modular monolith separation, deterministic scoring, input validation, and cost-conscious SAM blueprint, but key cloud controls (Cognito JWT verification, DynamoDB adapter, Lambda handlers, CloudWatch alarms, and AWS Budgets) are not yet implemented or deployed.

## Architecture Overview

```plantuml
@startuml TruLense Architecture (Phase 2 Local + Planned AWS SAM)
skinparam componentStyle rectangle

package "Client (Browser)" {
  [React + Vite + Tailwind UI] as UI
  [API Client + Demo Fallback] as ApiClient
  UI --> ApiClient
}

package "Phase 2 Local Runtime (Active)" {
  [Node.js node:http Router\n(/api/v1/*)] as LocalHttp
  [Auth Middleware\n(local-demo | cognito)] as LocalAuth
  [CompanyService & EvidenceService] as AppSvc
  [Deterministic ScoreCalculator] as Scorer
  [MockAiAnalyzer] as MockAI
  [LocalJsonStore\n(.local-data JSON)] as LocalStore

  LocalHttp --> LocalAuth
  LocalAuth --> AppSvc
  AppSvc --> Scorer
  AppSvc --> LocalStore
  AppSvc ..> MockAI
}

package "Planned AWS Target (infra/template.yaml — NOT DEPLOYED)" {
  [API Gateway HTTP API\n(v1, Throttled 10/20)] as HttpApi
  [Cognito User Pool\n(JWT Authorizer)] as Cognito
  [ReadCompaniesFunction\n(arm64 Lambda, 256MB)] as ReadFn
  [SubmitEvidenceFunction\n(arm64 Lambda, Reserved=2)] as SubmitFn
  [DynamoDB TruLenseCore\n(On-Demand + GSI1 + SSE)] as DDB
  [CloudWatch Logs\n(7-day retention)] as CW
  [Amazon Bedrock\n(amazon.nova-micro-v1:0 — Planned)] as Bedrock

  HttpApi --> ReadFn
  HttpApi --> Cognito
  Cognito --> SubmitFn
  ReadFn --> DDB
  SubmitFn --> DDB
  ReadFn --> CW
  SubmitFn --> CW
  SubmitFn ..> Bedrock
}

ApiClient --> LocalHttp : HTTP (local dev)
ApiClient ..> HttpApi : HTTPS (future Phase 3+)
@enduml
```

TruLense is currently a **Phase 2 local full-stack modular monolith** (`React + Vite + Tailwind` frontend talking to a zero-dependency `node:http` REST API) with an **undeployed AWS SAM blueprint** (`infra/template.yaml`). Business logic (`shared/domain/scoreCalculator.ts`) is cleanly decoupled from AI analysis (`MockAiAnalyzer`) and persistence (`LocalJsonStore`).

## Pillar Scorecard
| Pillar | Score (1-5) | Capabilities Assessed | Key Strength | Key Gap |
| :--- | :--- | :--- | :--- | :--- |
| Operational Excellence | 2 | 4 (unverified) | CI pipeline (`.github/workflows/ci.yml`), ADRs (`docs/adr/`), 7-day log retention in SAM | Missing Lambda handlers (`readHandler.ts`, `submitHandler.ts`), no SAM CI validation, no CloudWatch alarms |
| Security | 2 | 5 (unverified) | Input sanitization, PII redaction, `https://` URL checks, XML prompt isolation, least-privilege SAM IAM | Cognito JWT signature verification not implemented (`authMiddleware.ts`); SAM lacks response security headers |
| Reliability | 2 | 4 (unverified) | Deterministic scoring, frontend `ErrorBoundary`, `4s` API timeout with demo fallback | Single-process `LocalJsonStore` without backups/concurrency; no idempotency or DLQ for async processing |
| Performance Efficiency | 3 | 3 (unverified) | `arm64` Lambda target, On-Demand DynamoDB GSI1, small `~84 kB` gzipped bundle, `tabular-nums` UI | Synchronous submission path; no response caching headers (`ETag`/`Cache-Control`) on public `GET` routes |
| Cost Optimization | 3 | 3 (unverified) | \$0 spend in Phase 2; HTTP API, On-Demand DynamoDB, `ReservedConcurrentExecutions: 2`, Bedrock mocked | AWS Budgets & billing alarms not yet codified in IaC; no Bedrock token-cap enforcement in code |
| Sustainability | 3 | 2 (unverified) | Graviton2 `arm64` Lambda target, serverless scale-to-zero, zero idle EC2/NAT/RDS | No automated lifecycle archival policy for future evidence growth |
| Cloud Foundations (not in overall maturity) | not scored (org-level evidence not in scope) | 3 (unverified) | None in workload repo | Org-level management/audit account evidence not in scope |

## Per-Question Assessment
| ID | Capability | Status | Risk | Key Evidence |
| :--- | :--- | :--- | :--- | :--- |
| OPS01 | Observability & Telemetry (unverified) | Partially Implemented | High | `infra/template.yaml:161-198` defines 7-day LogGroups; no structured JSON logger or CloudWatch Alarms |
| OPS02 | Organization & CI Governance (unverified) | Implemented | Low | `.github/workflows/ci.yml:1-35` runs lint, typecheck, test, build; `docs/adr/` documents 5 decisions |
| OPS04 | Deployment & IaC Readiness (unverified) | Partially Implemented | Medium | `infra/template.yaml:124,173` references `readHandler.handler` and `submitHandler.handler` which do not exist yet |
| OPS08 | Workload Metrics & Alerts (unverified) | Not Implemented | High | No CloudWatch MetricFilters or Alarms in `infra/template.yaml` |
| SEC01 | Securely Operate Workload (unverified) | Partially Implemented | Low | `.env.example:1-16`, `.gitignore` exclude secrets; no live AWS account/CloudTrail in scope |
| SEC02 | Identities & Authentication (unverified) | Partially Implemented | High | `server/infrastructure/auth/authMiddleware.ts:26-34` checks Bearer prefix only; JWT signature/JWKS not verified |
| SEC03 | Permissions & Least Privilege (unverified) | Implemented | — | `infra/template.yaml:126-135,176-183` scopes DynamoDB actions per Lambda; zero wildcard `*` policies |
| SEC04 | Detection & Audit Logging (unverified) | Not Implemented | High | No structured security audit log for rejected auth/validation events in `server/infrastructure/http/app.ts:132-145` |
| SEC06 | Network & API Protection (unverified) | Partially Implemented | Medium | `app.ts:18-26` sets `nosniff`/`DENY`; `infra/template.yaml:92-116` lacks HTTP API security headers/WAF note |
| SEC08 | Data Protection & Privacy (unverified) | Partially Implemented | Low | `server/domain/piiRedactor.ts:12-38` redacts PII; `infra/template.yaml:39-40` enables DynamoDB SSE |
| REL04 | Distributed Failure & Idempotency (unverified) | Partially Implemented | Medium | `src/services/companyService.ts:48-61` has 4s timeout + fallback; `POST /evidence` lacks idempotency key |
| REL07 | Scaling & Concurrency Limits (unverified) | Partially Implemented | High | `infra/template.yaml:174` caps `ReservedConcurrentExecutions: 2`; `LocalJsonStore` is single-process only |
| REL09 | Backups & Persistence Durability (unverified) | Not Implemented | High | `server/infrastructure/persistence/localJsonStore.ts:39-57` uses local JSON; SAM DynamoDB lacks PITR config |
| REL11 | Testing & Fault Isolation (unverified) | Partially Implemented | Medium | 23 Vitest tests pass (`server/__tests__/api.test.ts`); SAM template is not validated in CI (`sam validate`) |
| PERF01 | Architecture & Compute Selection (unverified) | Implemented | — | `infra/template.yaml:22-24` selects `arm64` Node 22 Lambda; `src/` bundle is `84.39 kB` gzipped |
| PERF05 | Data Access & Caching (unverified) | Partially Implemented | Medium | `LocalJsonStore` serves reads in-memory; public `GET` routes set `Cache-Control: no-store` (`app.ts:22`) |
| PERF07 | Process & Payload Bounds (unverified) | Implemented | — | `app.ts:6,36-41` enforces `16 KB` max JSON body and `application/json` content-type |
| COST01 | Cloud Financial Management (unverified) | Partially Implemented | Medium | `docs/adr/0005` documents \$50/\$30 budget split; AWS Budgets & Billing Alarms not yet in IaC |
| COST02 | Usage & AI Spend Controls (unverified) | Partially Implemented | Medium | `MockAiAnalyzer` prevents Phase 2 spend; `infra/template.yaml:16-18` lacks Bedrock token-cap/budget params |
| COST06 | Cost Allocation Tagging (unverified) | Not Implemented | Low | `infra/template.yaml:32-198` defines no `Tags` (`Project`, `Environment`) on DynamoDB/APIs/Lambdas |
| SUS01 | Region & Compute Efficiency (unverified) | Implemented | — | `arm64` Graviton2 Lambdas, scale-to-zero On-Demand DynamoDB, zero idle EC2/NAT/RDS |
| SUS03 | Data Lifecycle & Archival (unverified) | Not Implemented | Low | No DynamoDB TTL attribute configured for rate-limit/ephemeral records in `infra/template.yaml:34-63` |
| FND01–FND03 | Cloud Foundations (unverified) | Cannot Determine | — | Org-level evidence not in scope (needs management or audit account access) |

## Recalled BP References (Unverified)
> **Disclosure:** `BP pages read: 0 / N in scope`. The BP IDs below are cited from internal knowledge and tagged `unverified`; they were not checked against the live AWS Well-Architected Framework TOC.

| BP ID | Recalled Title (unverified) | Status | Risk |
| :--- | :--- | :--- | :--- |
| OPS01-BP01 | Develop application telemetry (unverified) | Partially Implemented | High |
| OPS02-BP01 | Establish governance and CI/CD standards (unverified) | Implemented | Low |
| OPS04-BP01 | Implement infrastructure as code and deployment validation (unverified) | Partially Implemented | Medium |
| SEC02-BP01 | Use temporary credentials and strong token verification (unverified) | Partially Implemented | High |
| SEC03-BP01 | Define least-privilege access permissions (unverified) | Implemented | — |
| SEC04-BP01 | Configure service and application audit logging (unverified) | Not Implemented | High |
| SEC06-BP01 | Protect network and API endpoints (unverified) | Partially Implemented | Medium |
| SEC08-BP01 | Protect data at rest and redact sensitive data (unverified) | Partially Implemented | Low |
| REL04-BP01 | Use idempotency and decoupled async processing (unverified) | Partially Implemented | Medium |
| REL07-BP01 | Design for scaling and concurrency limits (unverified) | Partially Implemented | High |
| REL09-BP01 | Back up data and use durable storage (unverified) | Not Implemented | High |
| REL11-BP01 | Test reliability and validate IaC templates (unverified) | Partially Implemented | Medium |
| PERF01-BP01 | Select right-sized serverless compute (`arm64`) (unverified) | Implemented | — |
| COST01-BP01 | Implement cloud financial governance and budget alerts (unverified) | Partially Implemented | Medium |
| COST02-BP01 | Enforce usage quotas and AI token/cost controls (unverified) | Partially Implemented | Medium |
| COST06-BP01 | Tag resources for cost allocation (unverified) | Not Implemented | Low |
| SUS01-BP01 | Choose energy-efficient architectures (`arm64` serverless) (unverified) | Implemented | — |

## Critical and High Risk Findings

### F-01 · Security · Cognito JWT signature verification is not implemented in backend auth middleware
- **Status / Reference:** Partially Implemented · `SEC02-BP01 (unverified)` (page not read; internal knowledge)
- **Evidence:** [server/infrastructure/auth/authMiddleware.ts:26-34](file:///c:/Users/Kylie/Documents/GitHub/TruLense/server/infrastructure/auth/authMiddleware.ts#L26-L34) — `cognito` mode only checks `authHeader.startsWith('Bearer ')` and returns a placeholder `sub: 'cognito-verified-pending'`.
- **Impact Assessment:** **Impact Severe, Likelihood Medium (High)** — Any caller sending an arbitrary `Bearer` string would bypass application-level auth if deployed behind a misconfigured route.
- **Recommendation:** Implement JWKS signature, `iss`, `aud`, and `exp` verification using Node's built-in `node:crypto` (or `jose`) when `AUTH_MODE=cognito`, while keeping API Gateway `CognitoAuthorizer` ([infra/template.yaml:110-116](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L110-L116)) as the primary edge gate.
- **Effort / AWS Services:** Low–Medium (local Node crypto) · Amazon Cognito, API Gateway HTTP API.

### F-02 · Reliability · Local JSON persistence is single-process without backup, concurrency control, or DynamoDB adapter
- **Status / Reference:** Not Implemented (AWS adapter) · `REL09-BP01 (unverified)` (page not read; internal knowledge)
- **Evidence:** [server/infrastructure/persistence/localJsonStore.ts:39-99](file:///c:/Users/Kylie/Documents/GitHub/TruLense/server/infrastructure/persistence/localJsonStore.ts#L39-L99) — reads/writes a single local JSON file synchronously; [infra/template.yaml:34-63](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L34-L63) defines `TruLenseCoreTable` without `PointInTimeRecoverySpecification`.
- **Impact Assessment:** **Impact Severe, Likelihood Medium (High)** — Concurrent writes in local JSON can lose updates, and deploying without a DynamoDB repository adapter or PITR risks data loss.
- **Recommendation:** Implement `DynamoDBRepository` (Phase 3) and add `PointInTimeRecoverySpecification` only for `prod` in `infra/template.yaml` (omit in `dev` to save credits).
- **Effort / AWS Services:** Medium · Amazon DynamoDB.

### F-03 · Operational Excellence / Security · No structured observability, CloudWatch alarms, or AWS Budgets IaC defined
- **Status / Reference:** Not Implemented · `OPS01-BP01 (unverified)`, `SEC04-BP01 (unverified)` (page not read; internal knowledge)
- **Evidence:** [server/infrastructure/http/app.ts:141](file:///c:/Users/Kylie/Documents/GitHub/TruLense/server/infrastructure/http/app.ts#L141) logs only `'Unhandled API error'`; [infra/template.yaml:161-198](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L161-L198) defines LogGroups without `AWS::CloudWatch::Alarm` or `AWS::Budgets::Budget`.
- **Impact Assessment:** **Impact Moderate, Likelihood High (High)** — Errors, 4xx/5xx spikes, and unexpected Bedrock/Lambda spend would go undetected until credits are exhausted.
- **Recommendation:** Add a zero-dependency structured JSON logger (`requestId`, `route`, `statusCode`, `latencyMs` — never logging PII/bodies) locally right now (\$0 AWS spend), and add CloudWatch Alarms + `AWS::Budgets::Budget` (\$25/\$40/\$50) to `infra/template.yaml` before any deployment.
- **Effort / AWS Services:** Low · Amazon CloudWatch, AWS Budgets.

## Medium Risk Findings

- **F-04 · Security (`SEC06-BP01`, unverified) · Impact Moderate, Likelihood Medium:** [infra/template.yaml:92-116](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L92-L116) defines CORS and throttling (`10 req/s`, burst `20`), but lacks per-user submission quotas and Amplify response security headers (`CSP`, `X-Content-Type-Options`). **Fix:** Add `amplify.yml` custom headers and DynamoDB TTL rate-limit counter in Phase 3.
- **F-05 · Cost Optimization (`COST02-BP01`, unverified) · Impact Moderate, Likelihood Medium:** [server/infrastructure/ai/mockAiAnalyzer.ts:15-64](file:///c:/Users/Kylie/Documents/GitHub/TruLense/server/infrastructure/ai/mockAiAnalyzer.ts#L15-L64) mocks Bedrock safely, but input token truncation (`<= 2500` tokens) and content-hash cache checks are not yet enforced in `AIAnalysisInput`. **Fix:** Enforce input truncation and hash-based skip logic in `server/` locally (\$0 spend) before wiring Bedrock.
- **F-06 · Operational Excellence (`OPS04-BP01`, unverified) · Impact Moderate, Likelihood Medium:** [infra/template.yaml:124,173](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L124-L173) references `infrastructure/aws/readHandler.handler` and `submitHandler.handler` which do not exist yet, and [.github/workflows/ci.yml:22-35](file:///c:/Users/Kylie/Documents/GitHub/TruLense/.github/workflows/ci.yml#L22-L35) does not validate `infra/template.yaml`. **Fix:** Add YAML/CFN validation in CI and build thin Lambda adapters when entering Phase 3.
- **F-07 · Reliability / Performance (`REL04-BP01`, unverified) · Impact Moderate, Likelihood Medium:** [server/application/evidenceService.ts:39-108](file:///c:/Users/Kylie/Documents/GitHub/TruLense/server/application/evidenceService.ts#L39-L108) processes submissions without an `Idempotency-Key` or content-hash deduplication, risking duplicate records on client retries. **Fix:** Add SHA-256 content-hash deduplication locally in `EvidenceService` (\$0 AWS spend).

## Low Risk Findings

| ID | Pillar | Title | Recommendation |
| :--- | :--- | :--- | :--- |
| F-08 | Operational Excellence | Dev-only `vitest` advisories (`vitest`, `tinypool`, `@vitest/mocker`) in [package.json:37](file:///c:/Users/Kylie/Documents/GitHub/TruLense/package.json#L37) | Schedule approved semver-major upgrade to `vitest@5.x` and add Dependabot config. |
| F-09 | Cost Optimization | Missing cost-allocation `Tags` in [infra/template.yaml:32-198](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L32-L198) | Add `Tags: { Project: trulense, Environment: !Ref EnvironmentName }` to all SAM resources. |

## Cross-Pillar Trade-offs
1. **Cost Optimization vs. Reliability (`ReservedConcurrentExecutions: 2`):** Capping `SubmitEvidenceFunction` at `2` concurrent executions ([infra/template.yaml:174](file:///c:/Users/Kylie/Documents/GitHub/TruLense/infra/template.yaml#L174)) protects the \$80 AWS credit from wallet-draining floods, at the cost of throttling legitimate write bursts (`429`). Acceptable for a hackathon MVP.
2. **Cost Optimization vs. Security (No AWS WAF in MVP):** Omitting AWS WAF saves ~\$5–\$10/month against the \$3 API Gateway budget, relying instead on API Gateway throttling, Cognito JWT auth on writes, and strict `16 KB` payload validation. Revisit WAF if public traffic scales post-hackathon.

## Prioritize Improvements — Eisenhower Matrix

| Quadrant | Action | Findings |
| :--- | :--- | :--- |
| **Do First** (High Importance, Low Effort) | Implement immediately | **F-03** (structured JSON logger locally + Budgets/Alarms in SAM), **F-05** (input truncation & hash cache check), **F-06** (YAML check in CI), **F-01** (JWT verification prep) |
| **Plan** (High Importance, High Effort) | Schedule in Phase 3–4 | **F-02** (DynamoDB repository adapter), **F-04** (`amplify.yml` security headers + rate limits), **F-07** (content-hash deduplication + async Bedrock) |
| **Delegate** (Low Importance, Low Effort) | Batch & assign | **F-08** (`vitest` major upgrade), **F-09** (SAM cost-allocation tags) |
| **Defer** (Low Importance, High Effort) | Revisit post-MVP | Multi-region DR, OpenSearch semantic search, AWS WAF |

## Prioritized Remediation Plan

### Quick Wins (< 1 week) — "Do First"
| Finding | Action | SMART Goal | Owner Suggestion | Effort |
| :--- | :--- | :--- | :--- | :--- |
| **F-03 / F-05 / F-07 (Local \$0 Spend)** | Add structured JSON request logger (no PII), content-hash deduplication in `EvidenceService`, and input-token truncation in `aiAnalyzer.ts` | Implement all 3 locally with unit tests passing in CI within 2 days at **\$0 AWS cost** | Backend / Security Lead | Low |
| **F-01** | Implement real Cognito JWT signature/claims verification for `AUTH_MODE=cognito` | Complete and unit-test JWT verification before any AWS deployment | Security Lead | Low–Med |
| **F-03 / F-06** | Add `AWS::Budgets::Budget` (\$25/\$40/\$50) & CloudWatch Error Alarms to `infra/template.yaml`, plus `cfn-lint`/YAML check in CI | Update `infra/template.yaml` and `.github/workflows/ci.yml` prior to Phase 3 | Cloud / DevOps Lead | Low |

### Foundation (1–4 weeks) — "Plan"
| Finding | Action | Phases | Effort | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **F-02** | Implement `DynamoDBRepository` + Lambda handlers (`readHandler.ts`, `submitHandler.ts`) | Phase 3 | Medium | AWS Budgets active + user approval |
| **F-04** | Add `amplify.yml` security headers and DynamoDB TTL per-user daily quota | Phase 3 | Low–Med | Cognito User Pool deployed |

### Strategic / Delegate / Deferred
- **Delegate:** **F-08** (upgrade `vitest` to `5.x` with user approval), **F-09** (add `Tags` to `infra/template.yaml`).
- **Deferred:** AWS WAF, multi-region replication, and OpenSearch (excluded under the \$80 credit constraint).

## Next Steps (Recommended Top 3 Ranked by Priority)
1. **[Local — \$0 AWS Spend] Implement Structured JSON Request Logging + Content-Hash Deduplication + AI Input Truncation (F-03, F-05, F-07):** Can be built and tested 100% locally right now with zero cloud charges, improving operational visibility, preventing duplicate submissions, and bounding future Bedrock token costs.
2. **[Pre-Deployment Security] Implement Full Cognito JWT Verification & Cost-Budget IaC (F-01, F-03, F-09):** Add real JWKS/JWT verification in `authMiddleware.ts` and `AWS::Budgets::Budget` + `Tags` in `infra/template.yaml` before any `sam deploy`.
3. **[Phase 3 Foundation] Build DynamoDB Repository & Lambda Handler Adapters (F-02, F-06):** Wire `CompanyService` and `EvidenceService` to `TruLenseCoreTable` only after explicit budget approval.

---

Would you like me to:
- Deep-dive into a specific pillar with expanded analysis?
- Generate IaC templates to remediate a specific finding?
- Create a migration plan for a specific architectural change?
- Compare your workload against a specific WA Lens in detail?
- Turn these findings into guardrails (Config rules, alarms, permissions boundaries, SCPs, cfn-guard or CDK checks) that I deploy after you confirm and then test?
- Produce a WA Tool import for tracking in the AWS console? (Best practice IDs in this report come from the live framework and may not match the WA Tool's built-in lens.)
