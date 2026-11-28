# ADR 0007: Cryptographic Cognito JWT Verification & Deployment Readiness

- **Status:** Accepted (Phase 2.6 — Local & IaC Blueprint Only, Not Deployed)
- **Context:** The Well-Architected review flagged missing JWT signature verification (`F-01`), missing Lambda handler targets in SAM (`F-06`), missing cost tags/alarms/budget IaC (`F-03`, `F-09`), and missing CI template validation.
- **Decision:**
  1. Implement `CognitoJwtVerifier` (`server/infrastructure/auth/cognitoJwtVerifier.ts`) using Node's built-in `node:crypto` (`RS256` verification against JWKS with 5-min caching and rate-limited key-rotation refresh), failing closed in `NODE_ENV=production` if `AUTH_MODE !== 'cognito'`.
  2. Add minimal `readHandler.ts` and `submitHandler.ts` Lambda adapters matching `infra/template.yaml` while explicitly keeping `LocalJsonStore` until `DynamoDBRepository` is built in Phase 3.
  3. Add CloudWatch Error Alarms, conditional `AWS::Budgets::Budget` (\$50 alerts), `Tags`, `prod`-only PITR, `amplify.yml` security headers, `.github/dependabot.yml`, and `cfn-lint` in CI.
- **Consequences & Trade-offs:** Zero new runtime npm dependencies. Deploying `infra/template.yaml` still requires compiling/bundling TypeScript handlers (`sam build`) and implementing `DynamoDBRepository` in Phase 3.
