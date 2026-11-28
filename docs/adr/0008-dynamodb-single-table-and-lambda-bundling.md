# ADR 0008: DynamoDB Single-Table Design & Lambda TypeScript Bundling (Phase 3A)

- **Status:** Accepted (Phase 3A — Implemented Locally, Not Deployed)
- **Context:** Phase 3A replaces `LocalJsonStore` in AWS Lambda handlers (`readHandler.ts`, `submitHandler.ts`) with a production-ready `DynamoDBRepository` using AWS SDK v3 while preserving `LocalJsonStore` for local development (`npm run dev:api`) and avoiding table scans, duplicate evidence writes, or unresolved SAM build paths.
- **Decision:**
  1. **Single-Table Schema (`TruLenseCoreTable`):**
     - Company metadata: `PK = COMPANY#<companyId>`, `SK = METADATA`, `GSI1PK = COMPANIES`, `GSI1SK = COMPANY#<companyId>`.
     - Company slug lookup: `PK = SLUG#<slug>`, `SK = METADATA` so `findById(slug)` resolves in two `GetItem` calls with zero scans.
     - Evidence record: `PK = COMPANY#<companyId>`, `SK = EVIDENCE#<publishedOrSubmittedAt>#<evidenceId>`, queried in reverse chronological order (`ScanIndexForward: false`).
     - Content-hash deduplication lock: `PK = COMPANY#<companyId>`, `SK = HASH#<contentHash>`. `save()` uses `TransactWriteCommand` with `ConditionExpression: attribute_not_exists(PK)` on both the hash lock item and evidence item, mapping `TransactionCanceledException` (`ConditionalCheckFailed`) to `ConflictError` (HTTP 409).
  2. **Startup Configuration Validation:** `loadLambdaConfig` validates `TABLE_NAME` (required), `ENVIRONMENT` (`dev` | `prod`), and `AUTH_MODE` (`cognito` required in `prod`) before constructing `DynamoDBRepository`, failing fast with `ConfigurationError`.
  3. **SAM `esbuild` Bundling & `CodeUri`:** Set `CodeUri: ../` (repo root) and `Handler: server/infrastructure/aws/*.handler` with `Metadata.BuildMethod: esbuild` so `server/`, `shared/`, and `package.json` dependencies (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`) bundle cleanly, and added `npm run build:lambda` for local bundle verification.
- **Consequences & Trade-offs:**
  - Zero DynamoDB `Scan` operations; read Lambda remains scoped to `GetItem` + `Query` and submit Lambda remains scoped to `GetItem` + `PutItem` + `UpdateItem`.
  - Deploying to AWS still requires `sam build`/`sam deploy` with explicit user approval, plus seeding initial `DEMO_COMPANIES` items into `TruLenseCoreTable`.
