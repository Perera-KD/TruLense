# TruLense — Actual Evidence & Screenshots Used

Every visual and technical claim in the video is grounded in verified repository files, live AWS inspection, and live Amplify captures recorded on `2026-11-30`.

## 1. Live AWS Amplify Application Captures (1920×1080)
Captured directly from `https://main.d5vkxgaxntqb7.amplifyapp.com` via headless Chrome:
1. **`01_home.png`** — Live Home/Search screen (`Live API` indicator, 5 seeded company profiles: `CloudPulse Hosting` 63%, `ParcelFlow Direct` 52%, `ShieldMesh Privacy` 78%, `SwiftPay Financial` 42%, `TruLense (Self-Audit)` 57%).
2. **`02_swiftpay_top.png`** — Live `SwiftPay Financial` profile (`Matches 42% of claims`, `Gap Score: 58/100 · Notable Gap`, `API-backed (seeded demo)`, `Balanced Customer Perspectives`).
3. **`03_swiftpay_claims.png`** — Live claim-level breakdown (`Pricing & Billing` Match 90%, `Reliability & Delivery` Gap 22%, `Customer Support` Gap 15%, `Privacy & Data` Insufficient).
4. **`04_compare.png`** — Live side-by-side comparison (`SwiftPay Financial` vs. `CloudPulse Hosting` vs. `ParcelFlow Direct`, `Blind Comparison Mode`, `Highlight Differences`).
5. **`05_self_audit.png`** — Live `TruLense (Self-Audit)` screen showing the `AWS Well-Architected Review — Before / After Comparison`.

## 2. Repository & Infrastructure Evidence
- **Well-Architected Review Report:** `docs/aws-well-architected-review.md` (Review Date `2026-11-30`, 15 core BP pages via `aws___read_documentation`, 12 findings: 2 Critical, 4 High, 4 Medium, 2 Low, F-03 marked Remediated & E2E verified; F-01 and F-02 remain open).
- **Hackathon Submission Summary:** `docs/hackathon-submission.md` (5 company profiles, 20 seeded evidence records, 96 automated tests across 22 test files, deterministic `v1.0.0-demo` scoring, `EnableBedrock=false`).
- **F-03 IAM Boundary Diff:** `infra/iam/lambda-boundary.json` (added `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-*/index/GSI1`).
- **F-03 SAM Template Diff:** `infra/template.yaml` (added `!Sub ${TruLenseCoreTable.Arn}/index/GSI1` to `ModerateEvidenceFunction` policy).

## 3. Live AWS Verification Evidence (`2026-11-30`, Read-Only Inspection)
- **Live Amplify Frontend:** `GET https://main.d5vkxgaxntqb7.amplifyapp.com` → **HTTP 200**.
- **Live API Gateway Endpoint:** `GET https://qtbbtr98k9.execute-api.ap-southeast-1.amazonaws.com/v1/api/v1/companies` → **HTTP 200** returning 5 companies (`comp-cloudpulse`, `comp-parcelflow`, `comp-shieldvpn`, `comp-swiftpay`, `comp-trulense`).
- **Deployed Lambda Functions (`ap-southeast-1`, `nodejs22.x`, `arm64`):**
  - `trulense-read-companies-dev` (`readHandler.handler`)
  - `trulense-submit-evidence-dev` (`submitHandler.handler`)
  - `trulense-moderate-evidence-dev` (`moderationHandler.handler`)
- **Deployed Permissions Boundary:** `TruLenseLambdaPermissionsBoundary` default version **`v3`**, `PermissionsBoundaryUsageCount: 3`, including `table/trulense-core-*/index/GSI1`.
- **IAM Policy Simulation:** `aws iam simulate-principal-policy` on `arn:aws:iam::685217148407:role/trulense-dev-ModerateEvidenceFunctionRole-DgsvzMLGs6Mw` for `dynamodb:Query` on `arn:aws:dynamodb:ap-southeast-1:685217148407:table/trulense-core-dev/index/GSI1` → **`"Decision": "allowed"`**.
