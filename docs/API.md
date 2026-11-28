# TruLense REST API v1 Specification

Base URL (local): `http://localhost:3001/api/v1`

All responses return JSON with security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cache-Control: no-store`).

## Endpoints

### `GET /api/v1/health`
Returns service status and active `authMode` (`local-demo` or `cognito`).

### `GET /api/v1/companies?q=<search>`
Lists all companies or filters by name, industry, or tagline. Publicly accessible.
- **200 OK:** `{ "data": DemoCompany[], "count": number }`

### `GET /api/v1/companies/:companyId`
Retrieves a single company profile by `id` or `slug`.
- **200 OK:** `{ "data": DemoCompany }`
- **404 Not Found:** `{ "error": { "code": "NOT_FOUND", "message": "..." } }`

### `GET /api/v1/companies/:companyId/evidence`
Retrieves evidence records for a company, preserving `provenance` (`demo_seed` | `user_submitted`) and `verificationStatus` (`demo_sample` | `unverified` | `verified`).
- **200 OK:** `{ "data": EvidenceRecord[], "count": number }`

### `GET /api/v1/companies/:companyId/score`
Computes and returns the deterministic Promise Gap Score (`v1.0.0-demo`), category breakdown, and disclaimer.
- **200 OK:** `{ "data": CompanyScoreResponse }`

### `GET /api/v1/companies/:companyId/analysis`
Runs `AIAnalyzer` (locally `MockAiAnalyzer`) against the company's bounded evidence records and validates output through `validateAIAnalysisOutput` (rejecting numeric scores and hallucinated evidence IDs). Never alters deterministic scores.
- **200 OK:** `{ "data": { "status": "available" | "empty" | "unavailable", "companyId": string, "companyName": string, "evidenceCount": number, "analysis": AIAnalysisResult | null, "reason"?: string } }`
- **404 Not Found:** `{ "error": { "code": "NOT_FOUND", "message": "..." } }`
- **502 / 503:** `{ "error": { "code": "AI_ANALYSIS_INVALID" | "AI_UNAVAILABLE", "message": "..." } }` (never leaks prompt contents or internal stack traces)

### `POST /api/v1/evidence`
Submits new evidence. Passes through `requireContributorAuth` (open in `local-demo`, requires `Authorization: Bearer <token>` when `AUTH_MODE=cognito`).
- **Headers:** `Content-Type: application/json` (max payload `16 KB`)
- **Body:**
  ```json
  {
    "companyId": "comp-cloudpulse",
    "category": "pricing",
    "evidenceType": "customer_experience",
    "polarity": "negative",
    "sourceUrl": "https://example.com/review",
    "description": "Minimum 20 characters describing the claim or experience."
  }
  ```
- **201 Created:** `{ "data": EvidenceRecord, "meta": { "submittedByMode": "local-demo" } }`
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 DUPLICATE_EVIDENCE`, `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`.
- **Response Header:** Every response includes `X-Request-Id` for correlation in structured JSON logs.
