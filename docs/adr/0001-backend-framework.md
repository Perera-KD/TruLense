# ADR 0001: Zero-Dependency Node.js `node:http` Backend

- **Status:** Accepted (Phase 2)
- **Context:** Phase 2 requires a locally runnable Node.js + TypeScript REST API without introducing unnecessary dependencies or supply-chain risk. Node.js v24.21.0 natively executes `.ts` files via type stripping.
- **Decision:** Implement the HTTP transport using Node's built-in `node:http` module (`server/infrastructure/http/app.ts`) with a lightweight regex/method router, keeping `CompanyService` and `EvidenceService` framework-agnostic.
- **Alternatives Considered:** Express, Fastify, Hono. Express/Fastify add external dependencies and middleware weight; Hono is a strong candidate if routing complexity grows, and can be swapped into `server/infrastructure/http/` without touching application or domain layers.
- **Consequences & Trade-offs:** Zero new npm packages (0 production vulnerabilities), instant startup on Node 24, and direct portability to AWS Lambda handlers. Trade-off: manual route regex matching and JSON body parsing (~80 lines in `app.ts`).
