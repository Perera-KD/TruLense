# ADR 0002: Local JSON Persistence Behind Repository Interfaces

- **Status:** Accepted (Phase 2)
- **Context:** Phase 2 must run locally with zero AWS resources or paid databases while preparing for Amazon DynamoDB in Phase 3+.
- **Decision:** Define `CompanyRepository` and `EvidenceRepository` interfaces in `server/domain/repositories.ts` and implement `LocalJsonStore` (`server/infrastructure/persistence/localJsonStore.ts`) seeded from `DEMO_COMPANIES`.
- **Alternatives Considered:** SQLite (`better-sqlite3` requires native `.node` compilation, which is blocked by Windows Application Control in this environment) or DynamoDB Local (Docker overhead).
- **Consequences & Trade-offs:** Zero native binary issues and zero cloud cost. Trade-off: `LocalJsonStore` is single-process and lacks multi-writer locking; it will be replaced by a DynamoDB adapter before production deployment.
