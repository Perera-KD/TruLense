# TruLense — AWS Well-Architected Review Summary

*(Sanitized public summary of the internal Well-Architected review; account-specific resource IDs redacted.)*

## Review Scope & Methodology
- **Review Date:** `2026-11-30`
- **Skill Used:** Agent Toolkit `aws-well-architected-review` skill (`.agents/skills/aws-well-architected-review/SKILL.md`)
- **Methodology:** Live AWS Well-Architected Framework TOC discovery (`toc-contents.json`) + 15 core best-practice detail pages read via `aws___read_documentation`, combined with codebase/IaC inspection (`infra/template.yaml`, `infra/iam/*`, `guardrails/trulense-wa.guard`, `.github/workflows/ci.yml`, `server/infrastructure/aws/*`) and read-only AWS inspection in `ap-southeast-1`.
- **Workload State at Review:** Serverless backend `trulense-dev` deployed (`EnableBedrock=false`, synthetic demo dataset). AWS Amplify Hosting (`main.d5vkxgaxntqb7.amplifyapp.com`) was subsequently deployed and verified live on `2026-11-30`.

## Summary of Findings (12 Total)
- **Critical (2 — Open):**
  - **F-01 (`SEC02-BP02`, `SEC03-BP01`):** Deployer IAM user retains `AdministratorAccess`, no MFA, and a long-lived access key (`TruLenseSamDeployerRole` exists in `infra/iam/` locally, not yet deployed).
  - **F-02 (`SEC04-BP01`, `FND05-BP03`):** No AWS CloudTrail management-event trail is configured in the account.
- **High (4 — 1 Remediated, 3 Open):**
  - **F-03 (`SEC03-BP01`) — REMEDIATED:** `TruLenseLambdaPermissionsBoundary` and `ModerateEvidenceFunction` omitted the DynamoDB `GSI1` index ARN.
  - **F-04 (`OPS06-BP01`) — Open:** CloudWatch Lambda error alarms have `AlarmActions: []` (no SNS notification email configured).
  - **F-05 (`REL09-BP03`) — Open:** DynamoDB Point-in-Time Recovery (PITR) disabled in `dev` (`$0` cost trade-off).
  - **F-06 (`SEC05-BP03`) — Open:** Public HTTP API lacks CloudFront + AWS WAF.
- **Medium (4) & Low (2):** X-Ray tracing (`PassThrough`), `EnableReservedConcurrency=false` in `dev`, manual SAM CD (`F-10`), S3 SAM artifact lifecycle (`F-11`), single-region `dev` (`F-12`), and Amplify CSP verification (`F-09`, Amplify now live).

## Selected Recommendation & Rationale
**Selected:** **F-03 — Scope DynamoDB `GSI1` ARN in Permissions Boundary & `ModerateEvidenceFunction` Policy.**
- **Why selected:** Low-effort, zero-cost IAM least-privilege fix (`SEC03-BP01`) that directly unblocked `dynamodb:Query` on `GSI1` for the moderation queue without weakening boundaries or enabling paid services.

## Limitations
- Partial review (15 BP detail pages read in full; remaining BPs assessed at capability level or `Cannot Determine`).
- `F-01` and `F-02` remain open and are intentionally not represented as resolved.
