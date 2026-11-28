# TruLense Well-Architected CI Guardrails (`cfn-guard`)

TruLense enforces preventive AWS Well-Architected Framework guardrails in CI (`.github/workflows/ci.yml`) using **AWS CloudFormation Guard (`cfn-guard` v3.1.2)** against `infra/template.yaml` and positive/negative fixtures in `guardrails/fixtures/`.

## 1. Finding → Best-Practice ID → `cfn-guard` Rule Mapping

| Well-Architected Finding / Control | Verified BP ID (Ledger Shard) | `cfn-guard` Rule Name | Protected Infrastructure Setting | CI Failure Behavior |
| :--- | :--- | :--- | :--- | :--- |
| DynamoDB encryption at rest | `SEC08-BP02` (`S28.md`) | `wa_sec08_bp02_dynamodb_encryption_at_rest` | `TruLenseCoreTable.Properties.SSESpecification.SSEEnabled: true` | Fails `iac-validate` if SSE is disabled or omitted |
| Production DynamoDB PITR | `REL09-BP03` (`S09.md`) | `wa_rel09_bp03_dynamodb_pitr_configured` | `TruLenseCoreTable.Properties.PointInTimeRecoverySpecification.PointInTimeRecoveryEnabled` (supports `!If [IsProd, true, false]`) | Fails `iac-validate` if PITR config is removed |
| Write/moderation Lambda concurrency cap | `REL05-BP02` (`S07.md`) | `wa_rel05_bp02_write_lambda_reserved_concurrency` | `SubmitEvidenceFunction` & `ModerateEvidenceFunction` `ReservedConcurrentExecutions` (`1..10`, or `!If [UseReservedConcurrency, ...]` with explicit `EnableReservedConcurrency`) | Fails `iac-validate` if cap is invalid, > 10, or omitted without `EnableReservedConcurrency=false` |
| CloudWatch LogGroup retention | `SEC07-BP04` (`S27.md`) | `wa_sec07_bp04_log_group_retention` | `AWS::Logs::LogGroup` `RetentionInDays >= 7` | Fails `iac-validate` if any LogGroup has infinite or <7 day retention |
| Least-privilege Lambda IAM | `SEC03-BP01` (`S02.md`) | `wa_sec03_bp01_no_wildcard_iam_actions_or_resources` | Blocks `*`, `dynamodb:*`, `dynamodb:Scan`, `dynamodb:DeleteItem`, and `Resource: '*'` | Fails `iac-validate` if overly broad IAM permissions are added |
| Required CloudWatch Error Alarms | `OPS06-BP01` (`S12.md`) | `wa_ops06_bp01_lambda_error_alarms_present` | At least one `AWS::CloudWatch::Alarm` (`AWS/Lambda` `Errors`, `Threshold >= 1`) | Fails `iac-validate` if Lambda error alarms are removed |
| HTTP API throttling | `REL05-BP02` (`S07.md`) | `wa_rel05_bp02_http_api_throttling` | `TruLenseHttpApi.DefaultRouteSettings.ThrottlingBurstLimit` & `ThrottlingRateLimit` | Fails `iac-validate` if API throttling is removed |
| Cost-allocation resource tags | `COST02-BP01` (`S16.md`) | `wa_cost02_bp01_required_resource_tags` | `Project` and `Environment` tags on `Globals.Function`, DynamoDB, and `HttpApi` | Fails `iac-validate` if required tags are removed |
| Scoped Bedrock IAM ARNs | `SEC03-BP01` (`S02.md`) | `wa_sec03_bp01_bedrock_scoped_arns` | Conditional `bedrock:InvokeModel` statements cannot use `Resource: '*'` | Fails `iac-validate` if wildcard Bedrock resource is introduced |

## 2. Running Guardrails Locally

If `cfn-guard` (`3.1.2+`) is installed locally:

```bash
cfn-guard validate --rules guardrails/trulense-wa.guard --data infra/template.yaml --show-summary fail
cfn-guard validate --rules guardrails/trulense-wa.guard --data guardrails/fixtures/pass-dev.yaml --show-summary fail
cfn-guard validate --rules guardrails/trulense-wa.guard --data guardrails/fixtures/pass-prod.yaml --show-summary fail
```

## 3. Adding Future Guardrails

1. Confirm the Well-Architected Best Practice ID from `aws-well-architected-review-ledger/` (never invent BP IDs).
2. Add a rule in `guardrails/trulense-wa.guard` with a `wa_<bp_id>_<description>` name and `<<...>>` failure message.
3. Add a negative fixture (`guardrails/fixtures/fail-*.yaml`) demonstrating the rule catches the violation, and verify `pass-dev.yaml` / `pass-prod.yaml` remain green.
