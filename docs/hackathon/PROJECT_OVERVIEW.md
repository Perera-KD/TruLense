# TruLense — Project Overview

## Problem & Target Users
Consumers researching companies face an information gap: marketing pages highlight best-case claims while billing disputes, cancellation friction, and policy exceptions are scattered across forums and fine print.

**Target users:**
- Consumers comparing companies before purchasing or subscribing.
- Contributors submitting sourced evidence on company promises.
- Moderators verifying submissions before they affect public company records.

## Solution & Core Features
TruLense compares advertised company claims against reported customer experiences and surfaces a **Promise Gap Score** (`0–100`) using a deterministic, versioned TypeScript algorithm (`v1.0.0-demo`):
- **Company Search, Profiles & Compare:** 3-layer progressive disclosure, claim-level alignment (`fulfilled`, `partial`, `contradicted`, `insufficient_evidence`), and side-by-side comparison with Blind Comparison Mode.
- **Verified-Only Evidence & Moderation:** Submissions enter as `pending`, require Cognito `moderators` group approval (`TransactWriteItems`), and never inflate scores until verified.
- **TruLense Self-Audit:** Audits TruLense's own README/architecture promises against its Well-Architected Review ledger.
- **Isolated AI Boundary:** `MockAiAnalyzer` runs by default (`EnableBedrock=false`); AI outputs are schema-validated and strictly prohibited from computing or modifying scores.

## Architecture & AWS Services (`ap-southeast-1`)
TruLense uses a 4-layer modular monolith (`src/` presentation, `server/application/` use cases, `shared/domain/` + `server/domain/` rules, `server/infrastructure/` adapters):

| AWS Service | Responsibility | Status |
| :--- | :--- | :--- |
| **AWS Amplify Hosting** | Serves React 19 + TypeScript + Vite + Tailwind CSS SPA | **Verified live in AWS** (`main.d5vkxgaxntqb7.amplifyapp.com`) |
| **Amazon Cognito** | User Pool, OAuth2 + PKCE Hosted UI, `moderators` group | **Verified live in AWS** |
| **Amazon API Gateway (HTTP API)** | `v1` REST edge, stage throttling (`10/20`), `CognitoAuthorizer` | **Verified live in AWS** |
| **AWS Lambda (`nodejs22.x`, `arm64`)** | 3 scoped handlers (`read`, `submit`, `moderation`) | **Verified live in AWS** |
| **Amazon DynamoDB** | Single-table `trulense-core-dev` (`PAY_PER_REQUEST`, SSE, `GSI1`) | **Verified live in AWS** |
| **Amazon CloudWatch & AWS Budgets** | 7-day log retention, 3 error alarms (`AlarmActions: []`), `$0.50`/`$5.00` budgets | **Verified live in AWS** |
| **AWS SAM & CloudFormation** | IaC stack `trulense-dev` + `cfn-guard` CI guardrails | **Verified live in AWS** |
| **Amazon Bedrock** | Optional `BedrockAiAnalyzer` (`amazon.nova-micro-v1:0`) | **Disabled by default** (`EnableBedrock=false`) |
| **AWS CloudTrail** | Management-event audit trail | **Not configured** (`F-02` open) |
