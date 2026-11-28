# ADR 0005: Future AWS Evolution & \$80 Credit Cost Guardrails

- **Status:** Accepted (Pending Explicit User Approval Before Any Provisioning)
- **Context:** The project has a strict **\$80 USD** remaining AWS credit constraint, with a **\$50** planned max spend and **\$30** emergency reserve.
- **Decision:** Codify future AWS infrastructure in `infra/template.yaml` using pay-per-request serverless services (HTTP API Gateway, `arm64` Lambda with 7-day CloudWatch log retention, DynamoDB On-Demand, Cognito User Pool without paid add-ons) and prohibit EC2, NAT Gateways, RDS, and OpenSearch. Keep Phase 2 entirely local (`MockAiAnalyzer`, `LocalJsonStore`).
- **Alternatives Considered:** Provisioning dev AWS resources in Phase 2 or using RDS/OpenSearch.
- **Consequences & Trade-offs:** \$0 cloud spend during Phase 2. Future deployment requires setting up AWS Budgets alerts (\$25 / \$40 / \$50 total; \$10 / \$16 / \$20 Bedrock) and explicit user approval first.
