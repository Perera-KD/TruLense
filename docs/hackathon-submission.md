# TruLense — AWS Well-Architected Hackathon Submission

## 1. Project overview

TruLense is a consumer transparency platform that compares companies' advertised promises with customer-reported experiences and supporting evidence.

Consumers often struggle to determine whether a company's marketing claims reflect the actual customer experience. TruLense addresses this problem by organizing evidence against individual company claims and presenting a transparent Promise Gap Score.

The platform provides:
- Company profiles and advertised claims.
- Positive and negative customer evidence.
- Claim-level alignment classifications: fulfilled, partial, contradicted, and insufficient evidence.
- A Promise Gap Score from 0–100.
- Explanations and evidence-strength indicators.

TruLense is designed around evidence-first analysis, transparency, fairness, and responsible AI.

## 2. AWS architecture

The application uses an AWS serverless architecture.

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| API | Amazon API Gateway HTTP API |
| Compute | AWS Lambda, Node.js 22.x, arm64 |
| Database | Amazon DynamoDB, on-demand capacity |
| Authentication | Amazon Cognito |
| Infrastructure as Code | AWS SAM and CloudFormation |
| Monitoring | Amazon CloudWatch |
| Cost monitoring | AWS Budgets |

The application separates presentation, application logic, domain scoring rules, and infrastructure adapters.

The Promise Gap Score uses a deterministic, versioned TypeScript algorithm (`v1.0.0-demo`). Amazon Bedrock integration is planned but disabled by default. The current scoring system does not depend on live generative AI inference.

## 3. AWS Well-Architected review

We conducted an AWS Well-Architected review using the AWS Well-Architected Review skill.

The review covered the application codebase, infrastructure configuration, deployed AWS resources, the Well-Architected documentation table of contents, and 15 core best-practice documents.

The review was partial rather than exhaustive.

The assessment identified 12 findings:

- 2 Critical
- 4 High
- 4 Medium
- 2 Low

The findings highlighted opportunities to improve IAM security, audit logging, operational monitoring, and infrastructure permissions.

The full review is available at:

`docs/aws-well-architected-review.md`

## 4. Implemented recommendation: F-03 — DynamoDB GSI1 permissions

One High-severity finding identified a DynamoDB permissions gap.

The Lambda permissions boundary allowed queries against the base DynamoDB table but did not include the Global Secondary Index (GSI1) ARN. The moderation function's identity policy also lacked the required index permission.

This meant the effective permissions could prevent the functions from querying the index, even when their identity policies otherwise permitted access.

### Before

- The Lambda permissions boundary included the base table ARN only.
- The moderation Lambda identity policy did not include the GSI1 ARN.

### Remediation

We updated:

1. The `TruLenseLambdaPermissionsBoundary` managed policy, publishing version `v3` as the default.
2. The `ModerateEvidenceFunction` IAM policy in the AWS SAM template to include the GSI1 ARN.

We then deployed the changes through AWS SAM and CloudFormation.

### Verification

The remediation and workflow were verified through:

- Successful CloudFormation stack update.
- Successful IAM policy simulation returning `allowed` for `dynamodb:Query` on the GSI1 resource.
- Successful HTTP 200 response from the deployed companies API after deployment.
- Successful end-to-end authenticated contributor submission and moderator approval test: the approved synthetic test record persisted in DynamoDB, appeared in the company's evidence records, and did not alter the deterministic demo Promise Gap Score (synthetic test data remains distinct from genuine customer evidence).

## 5. Deployment and testing evidence

The application is deployed in AWS Singapore (`ap-southeast-1`).

The deployed environment includes:
- API Gateway HTTP API.
- Three Lambda functions.
- DynamoDB table `trulense-core-dev`.
- Cognito user pool and moderator group.
- CloudWatch monitoring resources.
- AWS Budgets.

The database was seeded with five company profiles and 20 evidence records.

Testing completed during development included:
- 96 automated tests passing across 22 test files.
- TypeScript type checking.
- Linting.
- Frontend production build.
- Lambda build.
- SAM validation and build.
- Live API verification returning HTTP 200.
- IAM permission simulation for the GSI1 query.

## 6. Responsible data and AI limitations

The demonstration dataset contains four fictional sample companies and one TruLense self-audit. The fictional company evidence is synthetic demonstration data, not independently collected customer research.

The application explicitly identifies demo data.

The Promise Gap Score is a deterministic project indicator, not a legal, financial, or definitive judgement about a company.

Bedrock is disabled by default, and no live Bedrock inference is claimed.

## 7. Future improvements

The review identified further improvements, including:

- Strengthening deployer IAM permissions and MFA controls (F-01).
- Enabling CloudTrail audit logging (F-02).
- Improving alarm notifications and operational observability.
- Further security and CI/CD hardening.

F-01 and F-02 remain open and have not been represented as completed.

## 8. Project repository

GitHub: https://github.com/Perera-KD/TruLense

## 9. Conclusion

TruLense demonstrates how an evidence-first consumer transparency application can be built and deployed using AWS serverless services.

The Well-Architected review helped identify concrete infrastructure risks, and the project implemented and verified a high-severity IAM permissions remediation.

The project prioritizes transparent scoring, clear evidence provenance, responsible data representation, and incremental security improvements.
