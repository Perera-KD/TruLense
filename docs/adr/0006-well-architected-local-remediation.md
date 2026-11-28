# ADR 0006: Well-Architected Local Remediation (F-03, F-05, F-07)

- **Status:** Accepted (Phase 2.5 — Local Only, \$0 AWS Spend)
- **Context:** The Well-Architected review identified three high-priority improvements that can be implemented locally with zero AWS credentials or charges:
  - **F-03:** Unstructured `console.error` logging with no `requestId`, `route`, `statusCode`, or `latencyMs`.
  - **F-05:** Unbounded AI input size and no content-hash caching on `MockAiAnalyzer`.
  - **F-07:** No content-hash deduplication in `EvidenceService`.
- **Decision:**
  1. Add `ConsoleJsonLogger` (`server/infrastructure/logging/logger.ts`) emitting single-line JSON (`timestamp`, `level`, `requestId`, `method`, `route`, `statusCode`, `latencyMs`, `errorCode?`) without bodies, evidence text, credentials, or PII.
  2. Enforce a configurable character budget (`DEFAULT_AI_MAX_INPUT_CHARS = 10_000`, approximating `~2,500` tokens at `~4 chars/token`) and SHA-256 `inputHash` caching in `MockAiAnalyzer`.
  3. Compute deterministic SHA-256 `contentHash` over `companyId | category | evidenceType | normalizedDescription` in `EvidenceService` and reject duplicates with `409 DUPLICATE_EVIDENCE`.
- **Consequences & Trade-offs:** Character limits are an approximation, not an exact Bedrock tokenizer; in-memory AI caching resets on server restart until backed by DynamoDB in Phase 3+.
