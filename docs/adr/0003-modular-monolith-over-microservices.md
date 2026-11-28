# ADR 0003: Modular Monolith Over Microservices

- **Status:** Accepted (Phase 2)
- **Context:** TruLense is an early-stage hackathon MVP with a small domain (companies, claims, evidence, scores).
- **Decision:** Structure the codebase as a 4-layer modular monolith (`Presentation`, `Application`, `Domain`, `Infrastructure`) with shared domain types and scoring in `shared/`.
- **Alternatives Considered:** Separate microservices for company catalog, evidence ingestion, and scoring, or Kubernetes/ECS orchestration.
- **Consequences & Trade-offs:** Fast local testing, simple deployment, and zero inter-service network latency or idle infrastructure cost. When deployed to AWS via SAM (`infra/template.yaml`), individual Lambda handlers (`ReadCompaniesFunction`, `SubmitEvidenceFunction`) can still invoke the same `Application` services independently.
