# TruLense — Before & After Comparison (F-03)

| Dimension | Before | After |
| :--- | :--- | :--- |
| **Permissions Boundary (`lambda-boundary.json`)** | Included only `table/trulense-core-*`; drifted from `GSI1` access needs. | Version `v3` default includes both `table/trulense-core-*` and `table/trulense-core-*/index/GSI1`. |
| **`ModerateEvidenceFunction` Policy (`infra/template.yaml`)** | Scoped only to `!GetAtt TruLenseCoreTable.Arn`. | Scoped to `!GetAtt TruLenseCoreTable.Arn` and `!Sub ${TruLenseCoreTable.Arn}/index/GSI1`. |
| **Effective `dynamodb:Query` on `GSI1`** | Authorization gap (`AccessDeniedException` risk on moderation queries). | `aws iam simulate-principal-policy` returns **`allowed`**. |
| **End-to-End Moderation Workflow** | Blocked/at risk when querying `GSI1`. | Verified E2E: contributor submission + moderator approval persisted in DynamoDB; live API HTTP 200; deterministic demo score unchanged. |
