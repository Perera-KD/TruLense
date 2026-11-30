# TruLense — Historical Baseline Evidence (Phase 2 Pre-Remediation)

> **Sanitized Historical Baseline (`2026-11-28`):** This public evidence document records the sanitized Phase 2 pre-remediation Well-Architected baseline (`Run ID: 20261128T044300Z-trul`) used by TruLense's Before/After self-audit comparison (`shared/data/trulenseSelfAudit.ts`). It replaces internal/confidential report references for clean repository checkouts without exposing sensitive infrastructure identifiers or local paths.

## Baseline Review Metadata
- **Snapshot:** Before (Original Review)
- **Run ID:** `20261128T044300Z-trul`
- **Review Date:** `2026-11-28T04:43:00Z`
- **Retrieval Method:** `internal_knowledge_disclosed` (Disclosed Degraded Title-Based Full Review: 0 / N live AWS BP pages read; 24 recalled capabilities; 9 findings: 0 Critical, 3 High, 4 Medium, 2 Low; Overall Maturity 2/5)
- **Workload State:** Phase 2 Local Full-Stack (Pre-Remediation; zero AWS resources deployed)

---

## Mapped Baseline Best-Practice Rows (13 Rows Across 5 Claims)

| Claim Area | BP ID | Title | Status | Risk | Observed Baseline Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| CloudWatch Alarms & Observability | `OPS01` | Observability & Telemetry (unverified) | Partially Implemented | High | `infra/template.yaml` defined 7-day LogGroups; no structured JSON logger or CloudWatch Alarms. |
| CloudWatch Alarms & Observability | `OPS08` | Workload Metrics & Alerts (unverified) | Not Implemented | High | No CloudWatch MetricFilters or Alarms in `infra/template.yaml`. |
| CloudWatch Alarms & Observability | `SEC04` | Detection & Audit Logging (unverified) | Not Implemented | High | No structured security audit log for rejected auth/validation events in `server/infrastructure/http/app.ts`. |
| Least-Privilege IAM & Cognito Auth | `SEC03` | Permissions & Least Privilege (unverified) | Implemented | None | `infra/template.yaml` scoped DynamoDB actions per Lambda with zero wildcard `*` policies. |
| Least-Privilege IAM & Cognito Auth | `SEC02` | Identities & Authentication (unverified) | Partially Implemented | High | `server/infrastructure/auth/authMiddleware.ts` checked Bearer prefix only and returned a placeholder `sub`. |
| CI-Validated Infrastructure | `OPS02` | Organization & CI Governance (unverified) | Implemented | Low | `.github/workflows/ci.yml` ran lint, typecheck, test, and build; `docs/adr/` documented 5 decisions. |
| CI-Validated Infrastructure | `OPS04` | Deployment & IaC Readiness (unverified) | Partially Implemented | Medium | `infra/template.yaml` referenced `readHandler.handler` and `submitHandler.handler` before Lambda handlers existed. |
| CI-Validated Infrastructure | `REL11` | Testing & Fault Isolation (unverified) | Partially Implemented | Medium | 23 Vitest tests passed; SAM template was not yet validated in CI (`sam validate`). |
| Evidence-First & Deterministic Scoring | `REL04` | Distributed Failure & Idempotency (unverified) | Partially Implemented | Medium | `src/services/companyService.ts` had 4s timeout + fallback; `POST /evidence` lacked idempotency key or content-hash deduplication. |
| Evidence-First & Deterministic Scoring | `COST02` | Usage & AI Spend Controls (unverified) | Partially Implemented | Medium | `MockAiAnalyzer` mocked Bedrock safely, but input token truncation and content-hash cache checks were not enforced. |
| Evidence-First & Deterministic Scoring | `SEC08` | Data Protection & Privacy (unverified) | Partially Implemented | Low | `server/domain/piiRedactor.ts` redacted PII; `infra/template.yaml` enabled DynamoDB SSE. |
| Live AWS & Bedrock Deployment | `FND01` / `FND01-FND03` | Cloud Foundations (unverified) | Cannot Determine | None | Org-level evidence not in scope (management/audit account access not present). |
| Live AWS & Bedrock Deployment | `REL09` | Backups & Persistence Durability (unverified) | Not Implemented | High | `localJsonStore.ts` used local JSON; DynamoDB adapter not yet implemented and SAM table lacked PITR. |
