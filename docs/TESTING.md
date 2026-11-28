# Testing Documentation — trulense

All tests run **100% locally** using Vitest (`vitest run`) without live AWS services, credentials, or cloud charges.

## Test Suites

1. **Domain & Deterministic Scoring (`shared/domain/*.test.ts` / `src/utils/*.test.ts`):**
   - `scoreCalculator.test.ts`: Aligned vs. contradicted bounds, Bayesian sample-size damping, `insufficient_evidence` exclusion, empty arrays, negative sample guard.
   - `urlSanitizer.test.ts`: `https://` allowlist and rejection of `javascript:`, `data:`, `http:`, and malformed URLs.
2. **Backend API Integration (`server/__tests__/api.test.ts`):**
   - Ephemeral `node:http` server on `127.0.0.1:0` testing `GET /companies`, `?q=` search, `GET /companies/:id`, `/evidence`, `/score`, `404`, `POST /evidence` (HTML stripping + PII redaction + `unverified` status), `400`, `401` (`cognito` mode), `413` (>16 KB), and `415` (`text/plain`).
3. **AI Boundary & PII Defense (`server/__tests__/aiAndPii.test.ts`):**
   - XML delimiter escaping, rejection of AI payloads containing numeric `gapScore`/`score`, filtering hallucinated evidence IDs, prompt-injection flagging in `MockAiAnalyzer`, and PII redaction.
4. **Frontend Integration (`src/App.test.tsx`):**
   - Editorial dossier rendering, company switching + automatic category reset, expandable evidence details, sentiment filtering, search no-results + `Escape` handling, and submission modal validation.

## Commands

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```
