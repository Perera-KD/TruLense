# TruLense

### The Gap Between Promise and Reality

[![CI](https://github.com/Perera-KD/TruLense/actions/workflows/ci.yml/badge.svg)](https://github.com/Perera-KD/TruLense/actions/workflows/ci.yml)

**TruLense** is an evidence-first consumer transparency platform that compares what companies promise in marketing pages and policy terms against verified customer reports, independent sources, and structured evidence.

- **Repository:** https://github.com/Perera-KD/TruLense
- **Live Frontend (AWS Amplify Hosting):** https://main.d5vkxgaxntqb7.amplifyapp.com
- **Demo Video:** https://youtu.be/khEfG-0y6-E
- **AWS Deployment Status:** **Backend (`trulense-dev` in `ap-southeast-1`) and Amplify Hosting frontend are deployed and verified live (HTTP 200).** Seeded with synthetic demo data; Amazon Bedrock is disabled by default (`EnableBedrock=false`); AWS CloudTrail is not yet configured (`F-02` open).

---

## 1. Problem & Solution

- **The Problem:** Marketing pages highlight a company's best promises, while billing disputes, cancellation friction, and independent reports are scattered across forums and fine print.
- **The Solution:** TruLense pairs a **deterministic Promise Gap Score** with a **human-verified evidence ledger**, **trust-ranked evidence highlights**, and **schema-validated AI synthesis/claim extraction** (strictly isolated from numeric scoring).

---

## 2. Main Features

- **Company Search, Profiles & Side-by-Side Compare:** Search-first discovery, 3-layer progressive disclosure profile, claim-vs-reality carousel, and 2–4 brand comparison with Blind Comparison Mode and Highlight Differences.
- **TruLense Self-Audit (“Auditing Its Own Promises”):** Dedicated `TruLense (Self-Audit)` profile mapping README/architecture promises to the repository's AWS Well-Architected Review ledger (`Before` vs `After` toggle).
- **Human Evidence Verification Workflow:** New submissions enter as `pending`, require Cognito `moderators` group approval/rejection with audit history, and never inflate scores until verified.
- **Trust-Ranked Strongest Evidence:** Deterministic ranking by verification status, evidence type, provenance, and validated `https://` source links.
- **AI Analysis & Claim Extraction (`MockAiAnalyzer` / `BedrockAiAnalyzer`):** Extracts structured claims from pasted pricing/terms content and synthesizes verified evidence; Bedrock is disabled by default (`EnableBedrock=false`).
- **Well-Architected CI Guardrails:** `cfn-guard 3.1.2`, `cfn-lint`, `sam validate --lint`, and `sam build` enforced on every push and pull request.

---

## 3. How the Promise Gap Score Works

Implemented in [`shared/domain/scoreCalculator.ts`](shared/domain/scoreCalculator.ts) (`0` = promises match reality, `100` = severe gap):

1. Evaluates structured claims (`fulfilled`: 8, `partial`: 48, `contradicted`: 88; `insufficient_evidence` excluded from penalty average), weighted by `evidenceStrength` (`low`: 0.6, `medium`: 1.0, `high`: 1.35).
2. Applies Bayesian sample-size damping toward neutral `50` (`priorWeight = 12`):
   $$\text{gapScore} = \text{round}\left(\frac{\text{rawGap} \times N + 50 \times 12}{N + 12}\right), \quad \text{alignmentScore} = 100 - \text{gapScore}$$
3. Assigns categorical confidence from verified sample size $N$: `Low` ($N < 50$ or unverified claims), `Medium` ($N \ge 50$), `High` ($N \ge 150$ and 0 insufficient claims).

---

## 4. Evidence Verification, Trust Ranking & Moderation

- **Verified-Only Scoring:** `POST /api/v1/evidence` always assigns `verificationStatus: 'pending'` and does not increment `evidenceSampleSize`. For live non-demo companies, `CompanyService.getCompanyScore()` computes sample size strictly from `filterVerifiedEvidence(records)`.
- **Moderation Workflow:** Authenticated members of the Cognito `moderators` group review `pending` submissions (`GET /api/v1/moderation/evidence`) and approve (`verified`, `+1` sample size atomically via `TransactWriteCommand`) or reject (`rejected`, required 5–500 char reason). Duplicate/concurrent decisions return `409 MODERATION_CONFLICT`.
- **Public Privacy Boundary:** Public `GET /evidence` excludes `rejected` records and strips internal `moderatorSub` and `moderationHistory`.
- **Deterministic Trust Ranking ([`shared/domain/evidenceTrustRanker.ts`](shared/domain/evidenceTrustRanker.ts)):** Excludes `pending`, `rejected`, and `unverified` items; ranks eligible items by `verified` (+100) > `demo_sample` (+40), `independent_report` (+30) > `advertised_claim` (+20) > `customer_experience` (+10), `independent_source` (+20) > `user_submitted` (+10) > `demo_seed` (+5), and valid `https://` URL (+15).

---

## 5. AI Usage & Responsible AI Boundaries

- **Strict Score Separation:** AI never computes or modifies Promise Gap Scores. `validateAIAnalysisOutput` and `validateClaimExtractionOutput` reject any `score`, `gapScore`, or `alignmentScore` fields, filter hallucinated evidence IDs, and drop invented categories.
- **Prompt-Injection Defense:** Untrusted evidence and pasted page text are PII-redacted (`redactPii`), XML-escaped, and wrapped in `<untrusted_evidence>` / `<untrusted_page_content>` delimiters.
- **Provider Modes:** `MockAiAnalyzer` runs locally by default. `BedrockAiAnalyzer` (`@aws-sdk/client-bedrock-runtime` `ConverseCommand`, default `apac.amazon.nova-micro-v1:0` when enabled) activates **only** when `ENABLE_BEDROCK=true` and `AI_PROVIDER=bedrock`, and never silently falls back to mock on failure (`503 AI_UNAVAILABLE`).

---

## 6. Architecture Overview

TruLense uses a **4-layer modular monolith**:

1. **Presentation (`src/`):** React 19, TypeScript, Tailwind CSS, `ClaimExtractorPanel`, `ModerationQueueScreen`, `TruLenseSelfAuditPanel`, accessible dialogs (`useDialogFocusTrap`).
2. **Application (`server/application/`):** `CompanyService` and `EvidenceService`.
3. **Domain (`shared/domain/`, `server/domain/`):** `scoreCalculator`, `evidenceTrustRanker`, `piiRedactor`, `urlSanitizer`, `aiAnalyzer` validation, repository ports.
4. **Infrastructure (`server/infrastructure/`):** `node:http` router (`app.ts`), `LocalJsonStore`, `DynamoDBRepository`, `CognitoJwtVerifier`, `MockAiAnalyzer`, `BedrockAiAnalyzer`, and AWS Lambda handlers (`readHandler.ts`, `submitHandler.ts`, `moderationHandler.ts`).

```mermaid
flowchart LR
  UI["React Frontend (src/)"] -->|"demo mode"| Demo["Static Demo Data"]
  UI -->|"api mode (REST / PKCE)"| API["Node.js HTTP API / Lambda Handlers"]
  API --> App["Application: CompanyService, EvidenceService"]
  App --> Domain["Domain: Deterministic Scorer, Trust Ranker, AI Validator"]
  App --> LocalDB["LocalJsonStore (Local Dev)"]
  App --> MockAI["MockAiAnalyzer (Default)"]
  API -->|"AWS Deployed (trulense-dev)"| DDB["DynamoDBRepository -> DynamoDB"]
  App -.->|"EnableBedrock=true (Disabled)"| Bedrock["BedrockAiAnalyzer -> Amazon Bedrock"]
```

---

## 7. Technology Stack & Repository Structure

| Layer | Implemented (Local / Code) | AWS Environment (`trulense-dev`, `ap-southeast-1`) |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS | AWS Amplify Hosting (`amplify.yml`) |
| **Backend** | Node.js 22, TypeScript, `node:http` router | AWS Lambda (`arm64`) + HTTP API |
| **Persistence** | `LocalJsonStore` (atomic JSON) | `DynamoDBRepository` (On-Demand + `GSI1`) |
| **Auth** | `local-demo` + `CognitoJwtVerifier` (RS256 JWKS + `moderators`) | Amazon Cognito User Pool & `CognitoAuthorizer` |
| **AI** | `MockAiAnalyzer` | `BedrockAiAnalyzer` (`amazon.nova-micro-v1:0`) |
| **IaC & Guardrails** | AWS SAM (`infra/template.yaml`), `cfn-guard` (`guardrails/`) | CloudWatch Logs (7d), Alarms, AWS Budgets |

```text
├── src/                  # React frontend (components, services, hooks, tests)
├── server/               # Application, domain, infrastructure (HTTP, AWS, auth, AI)
├── shared/               # Shared domain types, scorer, trust ranker, self-audit data
├── infra/                # AWS SAM template (template.yaml) & samconfig example
├── guardrails/           # cfn-guard rules (trulense-wa.guard) & pass/fail fixtures
├── scripts/              # Deployment CSP generator & post-deploy AWS smoke test
├── docs/                 # Architecture, API, Deployment, Guardrails, Pre-Deploy Audit
└── .github/workflows/    # CI pipeline (verify + iac-validate)
```

---

## 8. Local Setup, Configuration & Verification

### Prerequisites
- **Node.js 22+** and **npm**

### Quick Start
```bash
npm install
npm run dev          # Demo mode (frontend only)
```
For full-stack local API mode (set `VITE_DATA_MODE=api` in `.env.local` from [`.env.example`](.env.example)):
```bash
npm run dev:api      # Terminal 1: Node.js API on http://localhost:3001
npm run dev          # Terminal 2: Vite frontend on http://localhost:5173
```

### Verification Commands
```bash
npm run lint          # ESLint
npm run typecheck     # Frontend + server TypeScript
npm test              # Vitest suite
npm run build         # Production Vite bundle
npm run build:lambda  # esbuild Lambda CJS bundles
npm audit --omit=dev  # Production dependency audit
```

---

## 9. Implementation & Deployment Status

**Implemented and tested locally / in CI:**
- React frontend, Node.js/TypeScript backend, modular monolith, `LocalJsonStore` & `DynamoDBRepository` (mock-tested), `CognitoJwtVerifier` + `moderators` group enforcement, evidence submission & moderation, verified-only scoring & confidence, evidence trust ranking, `MockAiAnalyzer` & `BedrockAiAnalyzer` (mock-tested), `cfn-guard` Well-Architected CI guardrails, and AWS SAM template.

**Deployed and verified in AWS (`trulense-dev`, `ap-southeast-1`):**
- AWS Amplify Hosting frontend (`https://main.d5vkxgaxntqb7.amplifyapp.com`), API Gateway HTTP API, 3 Lambda functions (`nodejs22.x`, `arm64`), DynamoDB (`trulense-core-dev`, seeded with 5 synthetic demo profiles / 20 records), Cognito User Pool, CloudWatch Logs/Alarms, and AWS Budgets (live frontend and `GET /api/v1/companies` verified HTTP 200; Bedrock disabled by default).
- **Well-Architected Improvement (`F-03`):** Remediated missing DynamoDB `GSI1` ARN in `TruLenseLambdaPermissionsBoundary` (`v3`) and `ModerateEvidenceFunction`, verified via `aws iam simulate-principal-policy` (`allowed`) and E2E contributor submission + moderator approval (synthetic test record persisted without altering the deterministic demo Promise Gap Score).
- **Open Security / Ops Items:** Deployer IAM hardening (`F-01`), CloudTrail audit logging (`F-02`), SNS alarm notifications (`F-04`), and live Bedrock inference (`EnableBedrock=false`) remain open/disabled.

---

## 10. Hackathon & Architecture Documentation

- **Hackathon Submission Suite:** [`docs/hackathon/PROJECT_OVERVIEW.md`](docs/hackathon/PROJECT_OVERVIEW.md), [`WELL_ARCHITECTED_REVIEW.md`](docs/hackathon/WELL_ARCHITECTED_REVIEW.md), [`IMPLEMENTED_IMPROVEMENT.md`](docs/hackathon/IMPLEMENTED_IMPROVEMENT.md), [`BEFORE_AND_AFTER.md`](docs/hackathon/BEFORE_AND_AFTER.md), [`EVIDENCE_INDEX.md`](docs/hackathon/EVIDENCE_INDEX.md)
- **Demo Video & Script:** https://youtu.be/khEfG-0y6-E · [`deliverables/hackathon-video/`](deliverables/hackathon-video/)
- **Pre-Deployment Audit (Historical `2026-11-28`):** [`docs/PRE_DEPLOYMENT_AUDIT.md`](docs/PRE_DEPLOYMENT_AUDIT.md)
- **Guardrails Mapping:** [`docs/GUARDRAILS.md`](docs/GUARDRAILS.md) | **Development Guide:** [`DEVELOPMENT.md`](DEVELOPMENT.md)
- **Other Docs:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/API.md`](docs/API.md) · [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) · [`docs/TESTING.md`](docs/TESTING.md) · [`docs/adr/`](docs/adr/)
