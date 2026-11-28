# TruLense

### The Gap Between Promise and Reality

[![CI](https://github.com/Perera-KD/TruLense/actions/workflows/ci.yml/badge.svg)](https://github.com/Perera-KD/TruLense/actions/workflows/ci.yml)

**TruLense** is an evidence-first consumer transparency platform that compares what companies promise in advertisements and policy terms against customer experiences, independent reports, and structured evidence.

- **Repository:** https://github.com/Perera-KD/TruLense
- **Current Baseline:** Commit `42390ea` — Local full-stack modular monolith complete; AWS deployment not yet started.

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Development Status](#2-development-status)
- [3. Features Implemented](#3-features-implemented)
- [4. Technology Stack](#4-technology-stack)
- [5. Architecture](#5-architecture)
- [6. Development and Testing](#6-development-and-testing)
- [7. AWS Deployment Status](#7-aws-deployment-status)
- [8. AWS Well-Architected Review](#8-aws-well-architected-review)
- [9. Roadmap](#9-roadmap)
- [10. Documentation](#10-documentation)

---

## 1. Project Overview

### The Problem
Advertisements and marketing pages highlight a company's best claims, while customer experiences, billing disputes, and independent reports are scattered across platforms. Finding and comparing promises against reality takes significant effort.

### The Promise Gap Score
At the center of TruLense is the **Promise Gap Score** (`0` = promises match reality, `100` = severe gap):
- **Deterministic & Explainable:** Calculated by a pure domain algorithm (`shared/domain/scoreCalculator.ts`) from structured claim alignments and sample-size Bayesian damping—never generated or modified by an AI model.
- **Evidence-Linked:** Backed by categorized claims, positive and negative customer patterns, and confidence/uncertainty indicators.
- **Core Principles:** Evidence-first provenance (`demo_seed` vs. `user_submitted`, `demo_sample` vs. `unverified`), balanced analysis of positive and negative feedback, and responsible AI with explicit limitations.

---

## 2. Development Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| **Local Full-Stack App** | **Implemented & Tested** | React frontend + Node.js REST API (`/api/v1/*`) + `LocalJsonStore` |
| **AWS Code Adapters** | **Implemented (Not Deployed)** | `DynamoDBRepository`, `readHandler`, `submitHandler`, `CognitoJwtVerifier` |
| **AWS Infrastructure (SAM)** | **Validated in CI (Not Deployed)** | `infra/template.yaml` passes `cfn-lint`, `sam validate --lint`, `sam build` |
| **Amazon Bedrock Integration** | **Implemented (Disabled by Default)** | `BedrockAiAnalyzer` (`ConverseCommand`) wired via `ENABLE_BEDROCK=false` default; `MockAiAnalyzer` active locally |
| **Live AWS Resources** | **Not Provisioned** | Zero AWS resources created; \$0.00 cloud spend |

---

## 3. Features Implemented

- **Company Browsing, Search & Profiles:** Search-first discovery, 3-layer progressive disclosure profile, category filters, claim-vs-reality carousel, and side-by-side comparison (2–4 brands with Blind Comparison Mode and Highlight Differences).
- **Deterministic Promise Gap Score:** Explainable `0–100` gap/alignment scores, confidence levels (`Low` / `Medium` / `High`), and sample-size damping.
- **Positive & Negative Evidence Patterns:** Balanced perspectives highlighting strongest positive and negative reports alongside source provenance.
- **Evidence Submission & Deduplication:** Supports `customer_experience`, `advertised_claim`, and `independent_report` (with required `https://` URL), HTML/text sanitization, PII redaction, and SHA-256 content-hash duplicate rejection (`409 Conflict`).
- **Evidence Provenance & Verification Status:** Preserves `provenance` (`demo_seed`, `user_submitted`, `independent_source`) and `verificationStatus` (`demo_sample`, `unverified`, `pending_review`, `verified`) without claiming unverified submissions are verified.
- **AI Analysis Boundary (`MockAiAnalyzer`):** Wired via the `AIAnalyzer` interface to `GET /api/v1/companies/:companyId/analysis` with strict `validateAIAnalysisOutput` enforcement (rejects numeric scores, filters hallucinated evidence IDs, isolates AI failures from profile/score endpoints).
- **Local JSON Persistence:** `LocalJsonStore` with atomic temp-file + rename writes, corruption protection (`LocalStorePersistenceError`), and restart persistence.
- **Optional Cognito Integration:** Backend RS256 JWKS verification (`CognitoJwtVerifier`) and frontend Authorization Code + PKCE (`S256`) with OAuth `state` validation and token refresh.
- **Accessible Dialogs & Data-Source Modes:** Keyboard focus trapping (`useDialogFocusTrap`), `Escape` close, focus restoration, and truthful `demo` / `api` / `demo-fallback` UI indicators.

---

## 4. Technology Stack

| Layer | Implemented (Local / Code) | Configured / Planned (AWS) |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS | AWS Amplify Hosting (`amplify.yml`, not deployed) |
| **Backend** | Node.js 22, TypeScript, zero-dependency `node:http` router | AWS Lambda (`arm64`) + Amazon API Gateway HTTP API |
| **Persistence** | `LocalJsonStore` (atomic JSON file / in-memory) | `DynamoDBRepository` -> Amazon DynamoDB On-Demand + `GSI1` (not deployed) |
| **Authentication** | `local-demo` mode + `CognitoJwtVerifier` + PKCE client | Amazon Cognito User Pool & JWT Authorizer (not deployed) |
| **AI Analysis** | `MockAiAnalyzer` (bounded input, SHA-256 cache) | `BedrockAiAnalyzer` (`amazon.nova-micro-v1:0` / `apac.amazon.nova-micro-v1:0`, disabled unless `EnableBedrock=true`) |
| **Observability & IaC** | Structured JSON logger (`ConsoleJsonLogger`), AWS SAM (`infra/template.yaml`) | CloudWatch Logs (7-day retention), Alarms, AWS Budgets (not deployed) |

---

## 5. Architecture

TruLense follows a **4-layer modular monolith** so business logic stays independent of HTTP transport, persistence, and cloud SDKs:

1. **Presentation (`src/`):** React components, `useDialogFocusTrap`, `authService`, and `companyService` with `demo` and `api` modes.
2. **Application (`server/application/`):** `CompanyService` and `EvidenceService` enforcing validation, deduplication, provenance, and AI output validation.
3. **Domain (`shared/domain/`, `server/domain/`):** Pure entities, deterministic `calculatePromiseGapScore`, `redactPii`, `sanitizeExternalUrl`, `AIAnalyzer` boundary, and repository interfaces (`CompanyRepository`, `EvidenceRepository`).
4. **Infrastructure (`server/infrastructure/`):** `app.ts`, `LocalJsonStore`, `DynamoDBRepository`, `MockAiAnalyzer`, `CognitoJwtVerifier`, and Lambda handlers (`readHandler.ts`, `submitHandler.ts`).

```mermaid
flowchart LR
  UI["React Frontend (src/) [Implemented]"] -->|"demo mode"| Demo["Static Demo Data [Implemented]"]
  UI -->|"api mode (REST / PKCE)"| API["Node.js HTTP API / Lambda Handlers [Implemented]"]
  API --> App["Application Services: CompanyService, EvidenceService [Implemented]"]
  App --> Domain["Domain: Deterministic Score, PII Redactor, AIAnalyzer Boundary [Implemented]"]
  App --> LocalDB["LocalJsonStore (Atomic JSON) [Implemented]"]
  App --> MockAI["MockAiAnalyzer (Local) [Implemented]"]
  API -.->|"AWS SAM Target (Not Deployed)"| DDB["DynamoDBRepository -> DynamoDB [Code Implemented / Not Deployed]"]
  App -.->|"Phase 4+ Target"| Bedrock["BedrockAiAnalyzer -> Amazon Bedrock [Planned]"]
```

---

## 6. Development and Testing

### Prerequisites
- **Node.js 22+** and **npm**

### Setup & Local Run
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment (optional for local demo mode):**
   Copy `.env.example` to `.env.local` if overriding defaults:
   - Frontend: `VITE_DATA_MODE` (`demo` default, or `api`), `VITE_API_BASE_URL` (`http://localhost:3001`), and optional `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID`, `VITE_COGNITO_REDIRECT_URI`.
   - Backend: `PORT` (`3001`), `CORS_ALLOWED_ORIGIN` (`http://localhost:5173`), `AUTH_MODE` (`local-demo` or `cognito`), `COGNITO_ISSUER`, `COGNITO_CLIENT_ID`, `TRULENSE_DATA_FILE` (`.local-data/trulense-store.json`).
3. **Run in Demo Mode (frontend only, no backend required):**
   ```bash
   npm run dev
   ```
4. **Run Full-Stack Local API Mode:**
   Start the backend API and frontend dev server in separate terminals (with `VITE_DATA_MODE=api` in `.env.local` for live API mode):
   ```bash
   npm run dev:api
   npm run dev
   ```

### Verification Commands
```bash
npm run lint          # ESLint checks
npm run typecheck     # Frontend + server TypeScript typecheck
npm test              # Vitest unit & integration suite
npm run build         # Production Vite frontend build
npm run build:lambda  # esbuild bundle for AWS Lambda handlers
npm audit --omit=dev  # Production dependency vulnerability check
```

**Latest Local Verification (as of commit `42390ea`):**
- `npm run lint`: **Passed** (0 errors)
- `npm run typecheck`: **Passed**
- `npm test`: **Passed** (`12` test files, `65` tests passed)
- `npm run build`: **Passed**
- `npm run build:lambda`: **Passed** (`readHandler.cjs`, `submitHandler.cjs`)
- `npm audit --omit=dev`: **Passed** (`0` vulnerabilities)

*(These results reflect the latest local verification run at commit `42390ea` and are not a guarantee that future changes pass.)*

---

## 7. AWS Deployment Status

- **Deployment Status:** **Not started.** Zero AWS resources have been provisioned and \$0.00 has been spent.
- **Target Region:** Asia Pacific (Singapore) — `ap-southeast-1`.
- **Credit Constraint:** Remaining AWS credit is estimated at approximately **\$80 USD** (subject to confirmation); AWS Budgets alerts are notifications only, not hard spending caps.
- **Implementation vs. Live Verification:** `DynamoDBRepository` and Lambda handlers are implemented and unit-tested with mocks, **not** verified against live AWS services. Cognito Hosted UI OAuth settings (`UserPoolDomain`, `AllowedOAuthFlows`, `CallbackURLs`) still require deployment configuration, and Amazon Bedrock integration is planned.

---

## 8. AWS Well-Architected Review

- The Agent Toolkit `aws-well-architected-review` skill was installed and invoked earlier in the project.
- Because live AWS Documentation MCP retrieval (`aws___read_documentation`) was unavailable at the time, the initial review used **disclosed internal knowledge** (`0` live AWS best-practice pages read).
- That review identified architectural and security findings that informed local improvements (such as Cognito JWT verification, Lambda adapters, cost guardrails, and structured logging).
- A **live documentation-backed rerun** is still pending AWS Documentation MCP configuration in Antigravity.

---

## 9. Roadmap

1. Configure AWS Documentation MCP and rerun the Well-Architected review with live documentation.
2. Preserve the verified local baseline.
3. Deploy the initial AWS architecture (`ap-southeast-1`) upon explicit approval.
4. Verify live DynamoDB, Lambda, API Gateway, and Cognito integration.
5. Integrate Amazon Bedrock (`BedrockAiAnalyzer`).
6. Run the Well-Architected review against the live AWS implementation.
7. Implement at least one Well-Architected recommendation.
8. Capture before-and-after evidence for the hackathon submission.

---

## 10. Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [REST API v1 Specification](docs/API.md)
- [Deployment & Cost Guide](docs/DEPLOYMENT.md)
- [Well-Architected CI Guardrails](docs/GUARDRAILS.md)
- [Local Development Guide](DEVELOPMENT.md)
- [Testing Guide](docs/TESTING.md)
- [Phase 3E CI Validation](docs/PHASE-3E-VALIDATION.md)
- [Phase 4 Local Completion Plan](docs/PHASE-4-LOCAL-COMPLETION-PLAN.md)
- [Phase 4E Release-Readiness Report](docs/PHASE-4E-RELEASE-READINESS-REPORT.md)
- [Architecture Decision Records](docs/adr/)

---

**TruLense — Look beyond the promise.**
