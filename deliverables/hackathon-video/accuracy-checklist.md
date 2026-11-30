# TruLense — Final Accuracy & Verification Checklist

| # | Requirement / Claim | Verification Result | Evidence Source |
| :---: | :--- | :---: | :--- |
| 1 | **Maximum runtime ≤ 3 minutes (180s)** | **PASS** (~167.8s / 2:48) | `trulense-hackathon-demo.mp4` |
| 2 | **Live Amplify application loads** | **PASS** (HTTP 200, 5 companies rendered) | `https://main.d5vkxgaxntqb7.amplifyapp.com` + `01_home.png` |
| 3 | **Live API returns company data** | **PASS** (HTTP 200, 5 profiles) | `GET .../v1/api/v1/companies` |
| 4 | **Deployed Lambda handlers verified** | **PASS** (`nodejs22.x`, `arm64`, 3 functions) | `aws lambda list-functions --region ap-southeast-1` |
| 5 | **F-03 boundary & policy implemented** | **PASS** (Boundary `v3` + `ModerateEvidenceFunction` GSI1 ARN) | `infra/iam/lambda-boundary.json`, `infra/template.yaml`, `aws iam get-policy-version` |
| 6 | **F-03 IAM simulation returns `allowed`** | **PASS** (`Decision: "allowed"` for `dynamodb:Query` on `GSI1`) | `aws iam simulate-principal-policy` |
| 7 | **Contributor & moderator E2E workflow** | **PASS** (Documented E2E test; synthetic record persisted without changing deterministic score) | `docs/aws-well-architected-review.md`, `docs/hackathon-submission.md`, `README.md` |
| 8 | **Agent Toolkit Well-Architected Review skill distinction** | **PASS** (Accurately cites `docs/aws-well-architected-review.md` & `aws___read_documentation`, not a generic review) | `docs/aws-well-architected-review.md` |
| 9 | **Amazon Bedrock status accurately stated** | **PASS** (Explicitly shown as disabled: `EnableBedrock=false`; no live generative AI inference claimed) | `slide_03_architecture.png`, `infra/template.yaml` |
| 10 | **Deterministic Promise Gap Score (`v1.0.0-demo`)** | **PASS** (Explicitly stated in narration and architecture slide) | `shared/domain/scoreCalculator.ts`, `slide_03_architecture.png` |
| 11 | **Demo data accurately disclosed** | **PASS** (Synthetic demo dataset disclosed; not portrayed as real customer research) | `slide_03_architecture.png`, `01_home.png` |
| 12 | **F-03 scope not exaggerated** | **PASS** (Notes F-03 resolved specific GSI1 IAM gap; F-01 & F-02 remain open) | `slide_04_finding.png`, `slide_05_before_after.png` |
| 13 | **No copyrighted audio / no unauthorized uploads** | **PASS** (Original synthesized ambient pad + neural TTS; local files only, nothing published) | `deliverables/hackathon-video/` |
