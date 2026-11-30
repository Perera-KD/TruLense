# TruLense — Implemented Improvement (F-03)

## Original Problem
`ModerateEvidenceFunction` uses DynamoDB `GSI1` to query `pending` evidence submissions without scanning the table. However, both `infra/iam/lambda-boundary.json` (`TruLenseLambdaPermissionsBoundary`) and the `ModerateEvidenceFunction` inline IAM policy in `infra/template.yaml` originally granted `dynamodb:Query` only on the base table ARN (`table/trulense-core-*`), omitting `/index/GSI1`. In DynamoDB IAM, querying a GSI requires explicit permission on `table/.../index/GSI1`, creating a runtime `AccessDeniedException` authorization gap.

## Implementation Details
1. **Permissions Boundary (`infra/iam/lambda-boundary.json`):** Added `arn:aws:dynamodb:ap-southeast-1:<ACCOUNT_ID>:table/trulense-core-*/index/GSI1` to `TruLenseDynamoDBRuntime` and published managed policy version `v3` as default in AWS.
2. **Function Policy (`infra/template.yaml`):** Added `!Sub ${TruLenseCoreTable.Arn}/index/GSI1` to `ModerateEvidenceFunction`'s IAM `Resource` list.
3. **Deployment:** Updated CloudFormation stack `trulense-dev` (`UPDATE_COMPLETE`, `2026-11-30`).

## Benefits
- **Security (`SEC03-BP01`):** Eliminates policy drift between repository IaC and the deployed permissions boundary while maintaining least-privilege scoping (no wildcard `*`, no `Scan`, no `DeleteItem`).
- **Reliability:** Enables `ModerateEvidenceFunction` to query `GSI1` reliably under `TruLenseLambdaPermissionsBoundary`.
- **Cost:** `$0.00` additional AWS cost.

## Validation Results
- `aws iam simulate-principal-policy` on the deployed `ModerateEvidenceFunction` role returned `"Decision": "allowed"` for `dynamodb:Query` on `table/trulense-core-dev/index/GSI1`.
- `GET /api/v1/companies` returned **HTTP 200** post-deploy.
- Authenticated contributor submission + moderator approval succeeded end-to-end against Cognito and `trulense-dev` (synthetic test record persisted without altering the deterministic demo Promise Gap Score).

## Remaining Limitations
- `F-03` resolves the `GSI1` IAM permission gap only; `F-01` (deployer MFA/role), `F-02` (CloudTrail), and `F-04` (SNS alarm actions) remain open.
