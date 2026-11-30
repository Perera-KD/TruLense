# TruLense Architecture (Phase 3A)

> **Historical Phase 3A Note:** The Phase 3A trade-off note in Section 6 predates the formal `2026-11-30` Agent Toolkit Well-Architected Review. See [docs/hackathon/WELL_ARCHITECTED_REVIEW.md](hackathon/WELL_ARCHITECTED_REVIEW.md) for the executed review summary.

## 1. Modular 4-Layer Architecture

TruLense uses a **modular monolith** organized into four explicit layers so business logic stays independent of HTTP transport, persistence, and AWS SDKs:

- **Presentation (`src/`):** React 19 + TypeScript + Tailwind CSS components, `ErrorBoundary`, and centralized API client (`src/services/companyService.ts`) with graceful demo fallback.
- **Application (`server/application/`):** Use-case orchestration (`CompanyService`, `EvidenceService`) enforcing validation, provenance tagging, and deterministic score retrieval.
- **Domain (`shared/domain/`, `server/domain/`):** Pure domain entities (`types.ts`), deterministic `calculatePromiseGapScore`, `sanitizeExternalUrl`, `redactPii`, repository interfaces (`CompanyRepository`, `EvidenceRepository`), and provider-independent `AIAnalyzer` boundary.
- **Infrastructure (`server/infrastructure/`):** Zero-dependency `node:http` router (`app.ts`), `LocalJsonStore` (local dev), `DynamoDBRepository` (AWS Lambda), `MockAiAnalyzer`, `CognitoJwtVerifier`, and Lambda adapters (`readHandler.ts`, `submitHandler.ts`).

## 2. Local-to-AWS Adapter Mapping

| Layer / Concern | Local Dev (`\$0` AWS Spend) | Phase 3A+ (AWS Target in `infra/template.yaml`) |
| :--- | :--- | :--- |
| Frontend Hosting | Vite dev server / static `dist/` | AWS Amplify (manual/main-branch deploys) |
| HTTP Transport | `node:http` router (`app.ts`) | Amazon API Gateway HTTP API + AWS Lambda (`arm64`) |
| Persistence | `LocalJsonStore` (in-memory / JSON file) | `DynamoDBRepository` -> Amazon DynamoDB (`TruLenseCoreTable`, On-Demand) |
| Auth Boundary | `requireContributorAuth` (`local-demo`) | Amazon Cognito User Pool + JWT Authorizer |
| AI Analysis | `MockAiAnalyzer` (schema + ID validated) | `BedrockAiAnalyzer` (`amazon.nova-micro-v1:0`, disabled unless `ENABLE_BEDROCK=true` & `AI_PROVIDER=bedrock`) |
| Observability | Structured JSON console logger | Amazon CloudWatch Logs (7-day retention) + Alarms + Budgets |

## 3. Local vs. AWS Persistence

- **`LocalJsonStore`** (`server/infrastructure/persistence/localJsonStore.ts`) is preserved for local development (`npm run dev:api`) and fast unit/API tests. It seeds `DEMO_COMPANIES` in memory (optionally backed by `.local-data/trulense-store.json`) and performs array filtering.
- **`DynamoDBRepository`** (`server/infrastructure/persistence/dynamoDbRepository.ts`) is used by the AWS Lambda handlers (`readHandler.ts`, `submitHandler.ts`). It uses AWS SDK v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`), requires `TABLE_NAME` at startup via `loadLambdaConfig`, and executes zero table scans.

## 4. DynamoDB Single-Table Schema & Access Patterns (`TruLenseCoreTable`)

- **Verified-Only Score & Confidence Contribution:** New user submissions enter with `verificationStatus: 'pending'` and do **not** increment `company.evidenceSampleSize`. Only moderator-approved (`'verified'`) submissions atomically increment `evidenceSampleSize` (+1) via `applyModerationDecision`. Rejected (`'rejected'`) and duplicate (`409 DUPLICATE_EVIDENCE`) submissions never alter `evidenceSampleSize` or confidence (`Low` < 50, `Medium` >= 50, `High` >= 150 with 0 insufficient claims).
- **Deterministic Evidence Trust Ranking (`shared/domain/evidenceTrustRanker.ts`):**
  - `pending`, `pending_review`, `rejected`, and `unverified` items are strictly excluded from strongest-evidence highlights.
  - Eligible items (`verified`, or `demo_sample` only on static demo companies) are ranked deterministically: `verified` (+100) > `demo_sample` (+40); `independent_report` (+30) > `advertised_claim` (+20) > `customer_experience` (+10); `independent_source` (+20) > `user_submitted` (+10) > `demo_seed` (+5); valid `https://` `sourceUrl` (+15). Ties break by `publishedOrSubmittedAt` descending, then `id` ascending.

| Entity | `PK` | `SK` | `GSI1PK` | `GSI1SK` | Access Pattern & Operation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Company Metadata** | `COMPANY#<companyId>` | `METADATA` | `COMPANIES` | `COMPANY#<companyId>` | `list()`: `Query` `GSI1` (`GSI1PK = COMPANIES`)<br>`findById(id)`: `GetItem` (`PK`, `SK`)<br>`incrementEvidenceSampleSize()`: `UpdateItem` (`ADD`, `attribute_exists(PK)`) |
| **Company Slug Index** | `SLUG#<slug>` | `METADATA` | — | — | `findById(slug)`: `GetItem` -> resolves `companyId` -> `GetItem` |
| **Evidence Record** | `COMPANY#<companyId>` | `EVIDENCE#<timestamp>#<id>` | — | — | `listByCompanyId()`: `Query` (`PK`, `begins_with(SK, 'EVIDENCE#')`, `ScanIndexForward: false`) |
| **Content-Hash Lock** | `COMPANY#<companyId>` | `HASH#<contentHash>` | — | — | `findByContentHash()`: `GetItem` (`HASH#<hash>`) -> `GetItem` (`evidenceSk`)<br>`save()`: `TransactWriteItems` (conditional `attribute_not_exists(PK)` on both hash lock and evidence item) |

## 5. Evidence Trust Ranking, Verified Sample Size & Confidence

- **Verified-Only Score & Confidence Contribution:** New user submissions enter with `verificationStatus: 'pending'` and do **not** increment `company.evidenceSampleSize`. Only moderator-approved (`'verified'`) submissions atomically increment `evidenceSampleSize` (+1) via `applyModerationDecision`. Rejected (`'rejected'`) and duplicate (`409 DUPLICATE_EVIDENCE`) submissions never alter `evidenceSampleSize` or confidence (`Low` < 50, `Medium` >= 50, `High` >= 150 with 0 insufficient claims).
- **Deterministic Evidence Trust Ranking (`shared/domain/evidenceTrustRanker.ts`):**
  - `pending`, `pending_review`, `rejected`, and `unverified` items are strictly excluded from strongest-evidence highlights.
  - Eligible items (`verified`, or `demo_sample` only on static demo companies) are ranked deterministically: `verified` (+100) > `demo_sample` (+40); `independent_report` (+30) > `advertised_claim` (+20) > `customer_experience` (+10); `independent_source` (+20) > `user_submitted` (+10) > `demo_seed` (+5); valid `https://` `sourceUrl` (+15). Ties break by `publishedOrSubmittedAt` descending, then `id` ascending.

## 6. AWS Well-Architected Pillar Review & Trade-offs

> Note: The formal **Agent Toolkit Well-Architected Review** skill was not available in the coding environment; the table below documents architectural alignment and trade-offs, not a completed formal tool review.

| Pillar | Architectural Decisions Applied | Trade-offs |
| :--- | :--- | :--- |
| **Operational Excellence** | IaC prepared in `infra/template.yaml`, CI workflow (`.github/workflows/ci.yml`), ADRs in `docs/adr/`. | Single-process local store lacks distributed tracing until CloudWatch/Lambda integration. |
| **Security** | Server-side validation, `https://` URL checks, PII redaction, XML prompt isolation, `no-store` & `nosniff` headers, auth boundary. | `local-demo` auth mode trusts local callers; `AUTH_MODE=cognito` must be enforced before public deployment. |
| **Reliability** | Pure deterministic scoring, frontend `ErrorBoundary`, `4s` API timeout with graceful demo fallback. | Local JSON file store is single-node and not suitable for concurrent production writes. |
| **Performance Efficiency** | Cache-first read model, `tabular-nums` zero-reflow UI, `arm64` Lambda target, small `~83 kB` gzipped bundle. | Native `node:http` router is minimal; high-scale routing would benefit from API Gateway/Lambda splitting. |
| **Cost Optimization** | Zero cloud spend in Phase 2; DynamoDB On-Demand, HTTP API, 7-day log retention, `ReservedConcurrentExecutions: 2`. | Strict concurrency caps (`2`) limit burst write throughput to protect the \$80 credit ceiling. |
| **Sustainability** | `arm64` Graviton2 Lambda target, zero idle servers/EC2/NAT, cached AI results avoiding repeat inference. | None significant at MVP scale. |
