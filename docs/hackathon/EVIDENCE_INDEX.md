# TruLense — Evidence Index

## 1. Verified Live in AWS (`ap-southeast-1`, `2026-11-30`)
- **Amplify Hosting Frontend:** `https://main.d5vkxgaxntqb7.amplifyapp.com` (`TruLense`, HTTP 200).
- **CloudFormation Stack:** `trulense-dev` (`UPDATE_COMPLETE`).
- **API Gateway HTTP API:** `GET .../v1/api/v1/companies` (HTTP 200, 5 seeded profiles).
- **Lambda Functions (`nodejs22.x`, `arm64`):** `trulense-read-companies-dev`, `trulense-submit-evidence-dev`, `trulense-moderate-evidence-dev`.
- **IAM Boundary & `F-03` Simulation:** `TruLenseLambdaPermissionsBoundary` (`v3`, `PermissionsBoundaryUsageCount: 3`); `aws iam simulate-principal-policy` returned `allowed` for `dynamodb:Query` on `GSI1`.
- **CloudWatch & Budgets:** 3 Lambda error alarms (`OK`, `AlarmActions: []`); 2 AWS Budgets (`$0.50`, `$5.00`, `$0.00` actual spend).
- **Explicitly Unconfigured / Disabled:** `EnableBedrock=false` (Bedrock disabled); CloudTrail (`trailList: []`).

## 2. Verified in Repository Code & IaC
- **Domain & Scoring:** [`shared/domain/scoreCalculator.ts`](../../shared/domain/scoreCalculator.ts), [`shared/domain/evidenceTrustRanker.ts`](../../shared/domain/evidenceTrustRanker.ts), [`server/domain/`](../../server/domain/)
- **Backend & AWS Handlers:** [`server/application/`](../../server/application/), [`server/infrastructure/aws/`](../../server/infrastructure/aws/)
- **IaC & Guardrails:** [`infra/template.yaml`](../../infra/template.yaml), [`infra/iam/lambda-boundary.json`](../../infra/iam/lambda-boundary.json), [`guardrails/trulense-wa.guard`](../../guardrails/trulense-wa.guard)
- **CI Pipeline:** [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) (`verify` + `iac-validate` with `cfn-lint`, `sam validate --lint`, `cfn-guard 3.1.2`)
- **Review Ledger:** [`docs/hackathon/WELL_ARCHITECTED_REVIEW.md`](WELL_ARCHITECTED_REVIEW.md), [`aws-well-architected-review-ledger/`](../../aws-well-architected-review-ledger/)

## 3. Local Verification & Hackathon Deliverables
- **Local Checks (`2026-11-30`):** `npm run lint`, `npm run typecheck`, `npm test` (22 files, 97 tests passed), `npm run build`, `npm run build:lambda`, `npm audit --omit=dev` (0 vulnerabilities).
- **Video & Submission Assets:** [`deliverables/hackathon-video/trulense-hackathon-demo.mp4`](../../deliverables/hackathon-video/trulense-hackathon-demo.mp4), [`trulense-hackathon-demo.srt`](../../deliverables/hackathon-video/trulense-hackathon-demo.srt), [`cover-image.png`](../../deliverables/hackathon-video/cover-image.png), [`narration-script.md`](../../deliverables/hackathon-video/narration-script.md), [`storyboard.md`](../../deliverables/hackathon-video/storyboard.md), [`accuracy-checklist.md`](../../deliverables/hackathon-video/accuracy-checklist.md).
- **Owner Manual Actions (Optional):** Capture AWS Console screenshots of `TruLenseLambdaPermissionsBoundary` `v3` / Amplify Hosting if desired for external slide decks; address open `F-01` (deployer MFA/role) and `F-02` (CloudTrail) before production use.
