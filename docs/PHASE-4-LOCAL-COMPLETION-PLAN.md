# TruLense — Phase 4 Local Completion Plan

> **Scope:** Complete the local modular-monolith application (no AWS provisioning, no deployment, no live Bedrock calls). Preserve `LocalJsonStore`, `MockAiAnalyzer`, and all Phase 3A–3E AWS integrations.

---

## 1. Current Implementation Status

### Completed Functionality
- **Company Discovery & Search:** `HomeSearchScreen` filters companies by name, industry, and tagline with empty-state recovery; `GET /api/v1/companies?q=` implemented on backend (`app.ts`, `readHandler.ts`).
- **Company Profile & Deterministic Score:** `CompanyProfileScreen` renders 3-layer progressive disclosure, `GapMeter`, `ConfidenceIndicator`, `VerdictBadge`, category filter, claim carousel, and `SourceDrawer` ("Why this verdict?"). `calculatePromiseGapScore` (`shared/domain/scoreCalculator.ts`) computes deterministic 0–100 gap/alignment scores with sample-size Bayesian damping.
- **Compare Screen:** `CompareScreen` supports 2–4 companies, Blind Comparison Mode, and Highlight Differences.
- **Evidence Submission & Deduplication:** `EvidenceService` (`server/application/evidenceService.ts`) validates inputs, sanitizes HTML/control chars, redacts emails/phones/SSNs (`piiRedactor.ts`), enforces `https://` URLs (`urlSanitizer.ts`), computes SHA-256 `contentHash`, rejects duplicates with `409 ConflictError`, and saves with `provenance: 'user_submitted'`, `verificationStatus: 'unverified'`.
- **Persistence & Auth Boundaries:** `LocalJsonStore` (local dev), `DynamoDBRepository` (AWS Lambda, atomic `TransactWriteCommand`), `CognitoJwtVerifier` (backend RS256 JWKS), and `authService.ts` (frontend Authorization Code + PKCE + refresh).

### Missing / Incomplete Functionality
1. **AI Integration Not Wired (`Critical`):** `AIAnalyzer` / `MockAiAnalyzer` (`server/domain/aiAnalyzer.ts`, `server/infrastructure/ai/mockAiAnalyzer.ts`) is never called by `CompanyService` or exposed via any API route. `CompanyProfileScreen` only displays static `company.aiSummaryNote`.
2. **Frontend API Mode & Cognito Sign-In Gaps (`High`):**
   - No UI button triggers `buildCognitoAuthorizeUrl()` or `clearAuthToken()`, so users cannot sign in via Cognito in `VITE_DATA_MODE=api` mode.
   - `fetchCompanyEvidence()` (`src/services/companyService.ts`) catches API errors and silently falls back to `mapDemoInsightsToEvidence()` without notifying the user.
   - Frontend never calls `GET /api/v1/companies/:id/score` in `api` mode.
   - `Navbar` and `CompanyProfileScreen` hardcode `"Demo data"` / `"Demo dataset"` badges even when `dataSource === 'api'`.
3. **Persistence & File-Store Restart Coverage (`High`):**
   - `LocalJsonStore.save()` does not enforce `contentHash` uniqueness itself if called directly, and `writeFileSync` is non-atomic.
   - No test verifies `LocalJsonStore(filePath)` persistence across process/instance restarts.
4. **Submission & Verification UX Gaps (`Medium`):**
   - `SubmissionModal` omits `independent_report` option (supported by backend) and does not reset stale form/error state when reopened for a different company.
   - `CompanyProfileScreen` top positive/negative highlights do not display provenance/verification badges (`demo_sample` vs `unverified`).
5. **Accessibility & Edge-Case Polish (`Low`):**
   - `SourceDrawer` and `SubmissionModal` lack keyboard `Tab` focus trapping.

---

## 2. Prioritized Implementation Phases (Local Only)

### Phase 4B — Backend Wiring, `MockAiAnalyzer` Integration & Persistence Hardening *(Completed)*
- **Goal:** Wire `AIAnalyzer` (`MockAiAnalyzer`) into `CompanyService` + `GET /api/v1/companies/:companyId/analysis` (in `app.ts` and `readHandler.ts`) with graceful failure isolation; harden `LocalJsonStore` with atomic temp-file writes, corruption errors, and direct `contentHash` conflict guard.
- **Implemented Files:**
  - `server/application/companyService.ts` (`getCompanyAnalysis`, `AIAnalyzer` DI, `validateAIAnalysisOutput` boundary)
  - `server/infrastructure/http/app.ts` & `server/infrastructure/aws/readHandler.ts` (`GET /api/v1/companies/:companyId/analysis`)
  - `server/infrastructure/http/server.ts` (`MockAiAnalyzer` injection)
  - `server/infrastructure/persistence/localJsonStore.ts` (atomic temp-file + `renameSync`, `LocalStorePersistenceError`, direct `contentHash` deduplication)
  - `server/__tests__/companyAnalysisAndPersistence.test.ts` (AI integration & persistence restart/corruption tests)
- **Acceptance Criteria:**
  - `GET /api/v1/companies/:companyId/analysis` returns validated `AIAnalysisResult` (never includes numeric scores; handles AI provider errors without failing profile/score endpoints).
  - `LocalJsonStore(filePath)` persists submitted evidence and incremented `evidenceSampleSize` across restarts.
- **Tests:**
  - `LocalJsonStore` file-backed restart persistence and corrupted-file recovery tests.
  - `CompanyService` + `MockAiAnalyzer` integration and AI-failure resilience tests.
  - `GET /api/v1/companies/:id/analysis` tests in `api.test.ts` and `awsHandlersAndSam.test.ts`.

### Phase 4C — Frontend API Mode, Cognito Sign-In UI & Submission UX *(Completed)*
- **Goal:** Complete `VITE_DATA_MODE=api` integration, expose Cognito sign-in/sign-out controls when Cognito is configured, surface data-source/API-error notices accurately, and polish `SubmissionModal` & provenance badges.
- **Implemented Files:**
  - `src/types/trulense.ts` & `src/services/companyService.ts` (`ApiError`, `fetchCompanyScore`, `fetchCompanyAnalysis`, no silent demo fallback on `fetchCompanyEvidence`)
  - `src/components/Navbar.tsx` (truthful `Live API` / `Demo data` / `Demo fallback` badge, Cognito `Sign in` / `Sign out` controls)
  - `src/components/CompanyProfileScreen.tsx` (live `AIAnalysisResult` view, truthful dataset badge, `evidenceError` banner, provenance labels)
  - `src/components/SubmissionModal.tsx` (`independent_report` option, form reset on reopen, `401`/`403`/`409` handling)
  - `src/App.tsx` & `src/App.api.test.tsx` (API-mode integration and tests)
- **Acceptance Criteria:**
  - `Navbar` / `CompanyProfileScreen` accurately reflect `Live API` vs `Demo data` vs `Demo fallback`.
  - When `isCognitoConfigured()` is true, users can click **Sign in** (`buildCognitoAuthorizeUrl`) and **Sign out** (`clearAuthToken`).
  - `fetchCompanyEvidence` errors in `api` mode surface a clear notice instead of failing silently.
  - `SubmissionModal` resets state on reopen and supports `independent_report` with `https://` URL validation.
- **Tests:**
  - Frontend integration tests (`src/App.test.tsx` or `src/App.api.test.tsx`) covering `VITE_DATA_MODE=api` browsing, evidence fetch error notice, authenticated submission with Bearer token, and `409 Conflict` duplicate error rendering.

### Phase 4D — Accessibility & Final Local Verification *(Completed)*
- **Goal:** Add keyboard focus trapping in `SourceDrawer` and `SubmissionModal`, verify all user journeys end-to-end in local `demo` and `api` modes, and run full verification (`lint`, `typecheck`, `test`, `build`, `build:lambda`, `audit --omit=dev`).
- **Implemented Files:**
  - `src/hooks/useDialogFocusTrap.ts` (reusable dialog focus-trap hook: initial focus, dynamic `Tab`/`Shift+Tab` wrapping, `Escape` close, focus restoration, empty-dialog fallback)
  - `src/components/SourceDrawer.tsx` & `src/components/SubmissionModal.tsx` (wired `useDialogFocusTrap`, `tabIndex={-1}`, semantic `role="dialog"` / `aria-modal="true"`)
  - `src/components/DialogFocusTrap.test.tsx` (tests for initial focus, `Tab`/`Shift+Tab` wrapping, background isolation, `Escape` close, focus restoration, reopening, dynamic content change, and empty-dialog fallback)
- **Remaining Accessibility Limitations:**
  - `jsdom` tests verify DOM focus transitions and keyboard events; screen-reader announcements (`NVDA` / `VoiceOver`) and visual focus-ring contrast in live browsers are not automated in CI.
