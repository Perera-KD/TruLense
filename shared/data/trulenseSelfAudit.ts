import type {
  SelfAuditSnapshotKey,
  TruLenseSelfAudit,
} from '../domain/selfAuditTypes.ts';
import {
  countMappedLedgerRows,
  toAdvertisedClaims,
  toAuditEvidenceRecords,
} from '../domain/selfAuditTypes.ts';
import type { DemoCompany, EvidenceRecord } from '../domain/types.ts';

export const TRULENSE_COMPANY_ID = 'comp-trulense';

/**
 * Traceable self-audit dataset for "TruLense: Auditing Its Own Promises".
 *
 * Every claim comes from README.md / docs/ARCHITECTURE.md / docs/PHASE-3E-VALIDATION.md.
 * Every Before status comes from aws-well-architected-review-report.prev-20261128T100604Z.md
 * (Run ID: 20261128T044300Z-trul, internal_knowledge_disclosed, 0 BP pages read).
 * Every After status comes from aws-well-architected-review-ledger/S01.md..S43.md
 * (Run ID: 20261128T100604Z-tl4e, mcp_read via AWS Documentation MCP).
 */
export const TRULENSE_SELF_AUDIT: TruLenseSelfAudit = {
  companyId: TRULENSE_COMPANY_ID,
  companyName: 'TruLense (Self-Audit)',
  slug: 'trulense-self-audit',
  industry: 'Platform Self-Audit · AWS Well-Architected',
  tagline:
    'Auditing TruLense’s own README and architecture promises against its AWS Well-Architected Review ledger.',
  websiteDisplay: 'github.com/Perera-KD/TruLense',
  documentationLimitations: [
    'Zero AWS resources are deployed ($0.00 spend); live runtime, CloudTrail, Access Analyzer, and Bedrock checks remain Cannot Determine / unverified.',
    'The After review ledger (20261128T100604Z-tl4e) contains 37 verified mcp_read shards (S01.md–S36.md, S43.md); shards S37–S42 are absent from the repository.',
    'docs/well-architected/report.md reconciles the 20261128T044300Z-trul baseline with the 20261128T100604Z-tl4e ledger summary (154 BP rows), while a full standalone report for 20261128T100604Z-tl4e has not been synthesized.',
    'Mapped sample size equals the exact count of ledger rows linked to TruLense’s 5 audited promises (13 rows Before; 20 rows After), keeping Confidence at Low.',
  ],
  snapshots: {
    before: {
      key: 'before',
      label: 'Before (Original Review)',
      runId: '20261128T044300Z-trul',
      reviewDate: '2026-11-28T04:43:00Z',
      retrievalMethod: 'internal_knowledge_disclosed',
      methodologySummary:
        'Disclosed Degraded Title-Based Full Review using internal knowledge (0 / N live AWS BP pages read; 24 recalled capabilities; 9 findings: 0 Critical, 3 High, 4 Medium, 2 Low; Overall Maturity 2/5).',
      sourceDocument: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
      workloadStateLabel: 'Phase 2 Local Full-Stack (Pre-Remediation)',
      claims: [
        {
          claimId: 'tl-observability',
          category: 'reliability',
          promiseAreaLabel: 'CloudWatch Alarms & Observability',
          promiseText:
            'Structured JSON logger (ConsoleJsonLogger), 7-day CloudWatch LogGroups, CloudWatch Alarms, and AWS Budgets.',
          readmeSource: 'README.md:77 · docs/ARCHITECTURE.md:21',
          classification: 'planned',
          evidenceStrength: 'high',
          summaryFinding:
            'Before remediation: LogGroups existed in SAM, but ConsoleJsonLogger, CloudWatch Alarms, and AWS Budgets were not implemented (Finding F-03, High Risk).',
          remediationEvidence: [],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'OPS01',
              bpTitle: 'Observability & Telemetry (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'High',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'infra/template.yaml:161-198 defines 7-day LogGroups; no structured JSON logger or CloudWatch Alarms.',
              recommendation:
                'Add a zero-dependency structured JSON logger locally and add CloudWatch Alarms + AWS::Budgets::Budget to infra/template.yaml.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'OPS08',
              bpTitle: 'Workload Metrics & Alerts (unverified)',
              ledgerStatus: 'Not Implemented',
              riskLevel: 'High',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence: 'No CloudWatch MetricFilters or Alarms in infra/template.yaml.',
              recommendation: 'Add CloudWatch Error Alarms in infra/template.yaml before deployment.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'SEC04',
              bpTitle: 'Detection & Audit Logging (unverified)',
              ledgerStatus: 'Not Implemented',
              riskLevel: 'High',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'No structured security audit log for rejected auth/validation events in server/infrastructure/http/app.ts:132-145.',
              recommendation:
                'Emit single-line JSON logs with requestId, route, statusCode, and latencyMs without PII.',
            },
          ],
        },
        {
          claimId: 'tl-iam',
          category: 'privacy',
          promiseAreaLabel: 'Least-Privilege IAM & Cognito Auth',
          promiseText:
            'Scoped per-Lambda DynamoDB IAM policies (zero wildcard *, no Scan/DeleteItem) and Cognito RS256 JWT verification.',
          readmeSource: 'README.md:47,63,88 · docs/PHASE-3E-VALIDATION.md:43-44',
          classification: 'partially_implemented',
          evidenceStrength: 'high',
          summaryFinding:
            'Before remediation: SAM IAM policies were scoped without wildcards, but Cognito JWT signature verification was a placeholder (Finding F-01, High Risk).',
          remediationEvidence: [],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'SEC03',
              bpTitle: 'Permissions & Least Privilege (unverified)',
              ledgerStatus: 'Implemented',
              riskLevel: 'None',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'infra/template.yaml:126-135,176-183 scopes DynamoDB actions per Lambda; zero wildcard * policies.',
              recommendation: 'Maintain scoped IAM policies per Lambda.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'SEC02',
              bpTitle: 'Identities & Authentication (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'High',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                "server/infrastructure/auth/authMiddleware.ts:26-34 checks Bearer prefix only; returns placeholder sub: 'cognito-verified-pending'.",
              recommendation:
                'Implement JWKS signature, iss, aud, and exp verification when AUTH_MODE=cognito.',
            },
          ],
        },
        {
          claimId: 'tl-ci-iac',
          category: 'support',
          promiseAreaLabel: 'CI-Validated Infrastructure',
          promiseText:
            'AWS SAM infrastructure (infra/template.yaml) validated in CI via cfn-lint, sam validate --lint, and sam build.',
          readmeSource: 'README.md:48,131-136 · docs/PHASE-3E-VALIDATION.md:10-20',
          classification: 'partially_implemented',
          evidenceStrength: 'medium',
          summaryFinding:
            'Before remediation: CI ran lint, typecheck, and Vitest, but SAM templates were not validated in CI and Lambda handlers did not exist yet (Finding F-06).',
          remediationEvidence: [],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'OPS02',
              bpTitle: 'Organization & CI Governance (unverified)',
              ledgerStatus: 'Implemented',
              riskLevel: 'Low',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                '.github/workflows/ci.yml:1-35 runs lint, typecheck, test, build; docs/adr/ documents 5 decisions.',
              recommendation: 'Continue gating merges on CI checks.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'OPS04',
              bpTitle: 'Deployment & IaC Readiness (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'infra/template.yaml:124,173 references readHandler.handler and submitHandler.handler which do not exist yet.',
              recommendation:
                'Add YAML/CFN validation in CI and build thin Lambda adapters when entering Phase 3.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'REL11',
              bpTitle: 'Testing & Fault Isolation (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                '23 Vitest tests pass (server/__tests__/api.test.ts); SAM template is not validated in CI (sam validate).',
              recommendation: 'Add cfn-lint and sam validate to .github/workflows/ci.yml.',
            },
          ],
        },
        {
          claimId: 'tl-evidence-scoring',
          category: 'pricing',
          promiseAreaLabel: 'Evidence-First & Deterministic Scoring',
          promiseText:
            'Deterministic Promise Gap Score (shared/domain/scoreCalculator.ts) strictly separated from AI, with provenance, PII redaction, and SHA-256 deduplication.',
          readmeSource: 'README.md:35-38,57-61 · docs/ARCHITECTURE.md:9',
          classification: 'partially_implemented',
          evidenceStrength: 'medium',
          summaryFinding:
            'Before remediation: Deterministic scoring and PII redaction were active, but SHA-256 deduplication (F-07) and AI input-token caps/caching (F-05) were not yet implemented.',
          remediationEvidence: [],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'REL04',
              bpTitle: 'Distributed Failure & Idempotency (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'src/services/companyService.ts:48-61 has 4s timeout + fallback; POST /evidence lacks idempotency key or content-hash deduplication.',
              recommendation: 'Add SHA-256 content-hash deduplication locally in EvidenceService.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'COST02',
              bpTitle: 'Usage & AI Spend Controls (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'MockAiAnalyzer mocks Bedrock safely, but input token truncation (<= 2500 tokens) and content-hash cache checks are not enforced.',
              recommendation: 'Enforce input truncation and hash-based skip logic in server/.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'SEC08',
              bpTitle: 'Data Protection & Privacy (unverified)',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Low',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'server/domain/piiRedactor.ts:12-38 redacts PII; infra/template.yaml:39-40 enables DynamoDB SSE.',
              recommendation: 'Maintain PII redaction and encryption at rest.',
            },
          ],
        },
        {
          claimId: 'tl-aws-live',
          category: 'cancellation',
          promiseAreaLabel: 'Live AWS & Bedrock Deployment',
          promiseText:
            'AWS serverless deployment (ap-southeast-1) and Amazon Bedrock (amazon.nova-micro-v1:0) integration — explicitly documented as not yet provisioned.',
          readmeSource: 'README.md:49-50,153-156 · docs/DEPLOYMENT.md:3',
          classification: 'unverified',
          evidenceStrength: 'low',
          summaryFinding:
            'Unverified / Not Deployed: Zero AWS resources provisioned; DynamoDBRepository was not yet implemented (F-02) and org-level Cloud Foundations were out of scope.',
          remediationEvidence: [],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'FND01-FND03',
              bpTitle: 'Cloud Foundations (unverified)',
              ledgerStatus: 'Cannot Determine',
              riskLevel: 'None',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence: 'Org-level evidence not in scope (needs management or audit account access).',
              recommendation: 'Assess org-level controls once AWS account/org access is in scope.',
            },
            {
              sourceFile: 'aws-well-architected-review-report.prev-20261128T100604Z.md',
              bpId: 'REL09',
              bpTitle: 'Backups & Persistence Durability (unverified)',
              ledgerStatus: 'Not Implemented',
              riskLevel: 'High',
              retrievalMethod: 'internal_knowledge_disclosed',
              observedEvidence:
                'localJsonStore.ts:39-57 uses local JSON; DynamoDB adapter not yet implemented and SAM table lacks PITR.',
              recommendation: 'Implement DynamoDBRepository and add prod-only PITR in infra/template.yaml.',
            },
          ],
        },
      ],
    },
    after: {
      key: 'after',
      label: 'After (Verified Ledger)',
      runId: '20261128T100604Z-tl4e',
      reviewDate: '2026-11-28T10:06:04Z',
      retrievalMethod: 'mcp_read',
      methodologySummary:
        'Live AWS Documentation MCP review (mcp_read) across 37 shard files (S01.md–S36.md, S43.md) evaluating remediated local code, SAM IaC, and CI.',
      sourceDocument: 'aws-well-architected-review-ledger/S01.md–S43.md',
      workloadStateLabel: 'Phase 3–4 Local & IaC Remediated (Not Deployed to AWS)',
      claims: [
        {
          claimId: 'tl-observability',
          category: 'reliability',
          promiseAreaLabel: 'CloudWatch Alarms & Observability',
          promiseText:
            'Structured JSON logger (ConsoleJsonLogger), 7-day CloudWatch LogGroups, CloudWatch Alarms, and AWS Budgets.',
          readmeSource: 'README.md:77 · docs/ARCHITECTURE.md:21',
          classification: 'partially_implemented',
          evidenceStrength: 'high',
          summaryFinding:
            'Partially Implemented across 5 verified ledger rows: ConsoleJsonLogger, 7-day LogGroups, ReadErrorsAlarm, SubmitErrorsAlarm, and $50 Budget are codified, but alarms lack SNS AlarmActions (High risk) and X-Ray/API access logs are absent.',
          remediationEvidence: [
            'ADR 0006: ConsoleJsonLogger (server/infrastructure/logging/logger.ts:22-49) emits PII-free JSON logs.',
            'infra/template.yaml:252-285 adds ReadErrorsAlarm and SubmitErrorsAlarm; lines 287-322 add $50 TruLenseMonthlyBudget.',
          ],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-ledger/S03.md',
              bpId: 'SEC04-BP01',
              bpTitle: 'Configure service and application logging',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'server/infrastructure/logging/logger.ts:22-49 emits PII-free JSON logs; infra/template.yaml:201-205,245-249 sets 7-day Lambda LogGroups, but TruLenseHttpApi (:114-139) lacks AccessLogSettings and no CloudTrail.',
              recommendation:
                'Enable AccessLogSettings on TruLenseHttpApi v1 stage, log Cognito sub in submitHandler, and add CloudTrail/Logs data protection.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S03.md',
              bpId: 'SEC04-BP02',
              bpTitle: 'Prepare metrics, alarms, and dashboards',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:252-285 defines ReadErrorsAlarm and SubmitErrorsAlarm on AWS/Lambda Errors, but omits AlarmActions (SNS), CloudWatch dashboards, and API 4XX/auth metrics.',
              recommendation:
                'Attach an SNS topic to AlarmActions on both alarms and add a CloudWatch dashboard.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S11.md',
              bpId: 'OPS01-BP01',
              bpTitle: 'Develop application telemetry',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'logger.ts:22-49 emits PII-free JSON logs; infra/template.yaml:201-284 adds 7d LogGroups and error alarms, but lacks OTel/X-Ray, custom KPIs, API access logs, and AlarmActions.',
              recommendation:
                'Enable API Gateway access logs, emit CloudWatch EMF business KPIs, add ADOT/OpenTelemetry tracing, and attach SNS AlarmActions.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S12.md',
              bpId: 'OPS06-BP01',
              bpTitle: 'Create actionable alerts',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'High',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:252-285 defines ReadErrorsAlarm and SubmitErrorsAlarm (Lambda Errors >= 1) and lines 287-322 define TruLenseMonthlyBudget, but alarms omit AlarmActions, SNS targets, owners, and runbook links.',
              recommendation:
                'Attach an SNS topic via AlarmActions on both alarms, add API 5xx and DynamoDB throttle alarms, and link each alarm to a runbook.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S33.md',
              bpId: 'REL06-BP03',
              bpTitle: 'Send notifications with real-time processing and alarming',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'High',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:252-284 defines ReadErrorsAlarm and SubmitErrorsAlarm with no AlarmActions or SNS topic; lines 287-322 only notify on budget thresholds.',
              recommendation:
                'Add an SNS topic and attach AlarmActions/OKActions to ReadErrorsAlarm and SubmitErrorsAlarm.',
            },
          ],
        },
        {
          claimId: 'tl-iam',
          category: 'privacy',
          promiseAreaLabel: 'Least-Privilege IAM & Cognito Auth',
          promiseText:
            'Scoped per-Lambda DynamoDB IAM policies (zero wildcard *, no Scan/DeleteItem) and Cognito RS256 JWT verification.',
          readmeSource: 'README.md:47,63,88 · docs/PHASE-3E-VALIDATION.md:43-44',
          classification: 'partially_implemented',
          evidenceStrength: 'high',
          summaryFinding:
            'Partially Implemented (1 Implemented, 3 Partially Implemented): RS256 JWKS verification, PKCE, and scoped DynamoDB IAM policies are built, but CI lacks Access Analyzer checks and SAM omits Cognito Hosted UI domain/OAuth flows.',
          remediationEvidence: [
            'Phase 3A–3D (a7d10a9): CognitoJwtVerifier (server/infrastructure/auth/cognitoJwtVerifier.ts) verifies RS256 JWKS, iss, aud, and exp.',
            'src/services/authService.ts implements Authorization Code + PKCE (S256); infra/template.yaml:150-160,215-225 scopes DynamoDB IAM.',
          ],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-ledger/S02.md',
              bpId: 'SEC03-BP01',
              bpTitle: 'Grant least privilege access in workload components',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:150-160,215-225 give ReadCompanies and SubmitEvidence distinct scoped DynamoDB policies; .github/workflows/ci.yml:62-68 lacks IAM Access Analyzer policy checks and permissions boundaries.',
              recommendation:
                'Add IAM Access Analyzer custom policy checks (CheckNoNewAccess) in CI and attach permissions boundaries in infra/template.yaml.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S02.md',
              bpId: 'SEC03-BP02',
              bpTitle: 'Use scalable and centralized permissions management in your workload',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Low',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:85-138,233-234 enforces CognitoAuthorizer on POST /api/v1/evidence; submitHandler.ts:63-66 and authMiddleware.ts:25-60 check auth only without Cognito groups or RBAC/ABAC/PBAC.',
              recommendation:
                'Enforce Cognito user pool groups/OAuth scopes before adding privileged or multi-role routes.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S01.md',
              bpId: 'SEC02-BP04',
              bpTitle: 'Rely on a centralized identity provider for users and machines',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:85-138, cognitoJwtVerifier.ts:114-182, and authService.ts:118-246 use Cognito + RS256 JWKS + PKCE, but template.yaml:84-112 lacks UserPoolDomain, OAuth flows/callbacks, MFA, and auth-event alarms.',
              recommendation:
                'Add AWS::Cognito::UserPoolDomain, OAuth code flow/callbacks, and optional TOTP MFA to infra/template.yaml.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S03.md',
              bpId: 'SEC09-BP03',
              bpTitle: 'Authenticate network communications',
              ledgerStatus: 'Implemented',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'template.yaml:131-139,233-234 enforces CognitoAuthorizer JWTs on writes; cognitoJwtVerifier.ts:42-182 verifies RS256 JWKS; dynamoDbRepository.ts:150-155 uses AWS SDK SigV4 IAM auth.',
              recommendation: 'Maintain JWT/SigV4 authentication boundaries.',
            },
          ],
        },
        {
          claimId: 'tl-ci-iac',
          category: 'support',
          promiseAreaLabel: 'CI-Validated Infrastructure',
          promiseText:
            'AWS SAM infrastructure (infra/template.yaml) validated in CI via cfn-lint, sam validate --lint, and sam build.',
          readmeSource: 'README.md:48,131-136 · docs/PHASE-3E-VALIDATION.md:10-20',
          classification: 'partially_implemented',
          evidenceStrength: 'high',
          summaryFinding:
            'Partially Implemented across 4 verified ledger rows: CI gates PRs with lint, typecheck, Vitest, cfn-lint, sam validate --lint, and sam build, but lacks SAST/SCA gating and automated CD deploy/rollback.',
          remediationEvidence: [
            'Commit b04c695 & docs/PHASE-3E-VALIDATION.md: GitHub Actions run 46128773992 passed cfn-lint, sam validate --lint, and sam build.',
            'readHandler.ts and submitHandler.ts implemented and bundled into dist-lambda/*.cjs via esbuild.',
          ],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-ledger/S04.md',
              bpId: 'SEC11-BP03',
              bpTitle: 'Automate testing throughout the development and release lifecycle',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                '.github/workflows/ci.yml:25-68 runs lint, typecheck, Vitest security tests, cfn-lint, and sam validate --lint, but lacks SAST, SCA (npm audit), DAST, and SBOM steps.',
              recommendation:
                'Add SAST (CodeQL/Inspector), npm audit gating, SBOM generation, and post-deploy DAST checks to CI.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S10.md',
              bpId: 'OPS03-BP01',
              bpTitle: 'Adopt a configuration, build, and release pipeline',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                '.github/workflows/ci.yml:10-68 runs verify and iac-validate (cfn-lint, sam build); amplify.yml:1-18 defines frontend build; no backend CD deploy/rollback stage or drift detection.',
              recommendation:
                'Add automated SAM staging/prod deploy jobs with CloudFormation rollback triggers and AWS Config drift detection.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S10.md',
              bpId: 'OPS03-BP02',
              bpTitle: 'Test and validate any and all changes',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                '.github/workflows/ci.yml:25-68 gates PRs with lint, typecheck, Vitest, cfn-lint, sam validate --lint, and sam build; no SCA/npm audit step or pre-prod live AWS integration tests.',
              recommendation:
                'Add npm audit --omit=dev to CI and run smoke tests against a dev SAM stack before prod.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S36.md',
              bpId: 'REL08-BP05',
              bpTitle: 'Deploy changes with automation',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                '.github/workflows/ci.yml:10-68 automates app tests, cfn-lint, sam validate --lint, and sam build, while docs/DEPLOYMENT.md relies on manual sam deploy and seed:aws.',
              recommendation:
                'Automate OIDC-authenticated SAM deployments once AWS deployment is approved.',
            },
          ],
        },
        {
          claimId: 'tl-evidence-scoring',
          category: 'pricing',
          promiseAreaLabel: 'Evidence-First & Deterministic Scoring',
          promiseText:
            'Deterministic Promise Gap Score (shared/domain/scoreCalculator.ts) strictly separated from AI, with provenance, PII redaction, and SHA-256 deduplication.',
          readmeSource: 'README.md:35-38,57-61 · docs/ARCHITECTURE.md:9',
          classification: 'implemented',
          evidenceStrength: 'high',
          summaryFinding:
            'Implemented (2 Implemented, 2 Partially Implemented): Deterministic scoring, 4-layer modular boundaries, SHA-256 deduplication, and AI input-bounded caching are verified; DynamoDB/JWKS circuit breakers are noted as future hardening.',
          remediationEvidence: [
            'ADR 0006 & commit 42390ea: EvidenceService computes SHA-256 contentHash (409 DUPLICATE_EVIDENCE) and MockAiAnalyzer enforces 10,000-char cap + inputHash cache.',
            'S18.md SUS03-BP03 & S32.md REL03-BP01 marked Implemented in verified mcp_read ledger.',
          ],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-ledger/S18.md',
              bpId: 'SUS03-BP03',
              bpTitle: 'Use the most resource-efficient computational approach',
              ledgerStatus: 'Implemented',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'shared/domain/scoreCalculator.ts:27-88 uses deterministic scoring; evidenceService.ts:50-64 uses SHA-256 dedup; mockAiAnalyzer.ts:29-48 caches/truncates input; infra/template.yaml:18 targets amazon.nova-micro-v1:0.',
              recommendation: 'Keep deterministic scoring and input-bounded AI caching.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S32.md',
              bpId: 'REL03-BP01',
              bpTitle: 'Choose how to segment your workload',
              ledgerStatus: 'Implemented',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'docs/adr/0003-modular-monolith-over-microservices.md:1-7 documents the 4-layer modular monolith choice; infra/template.yaml:144-244 splits stateless ReadCompaniesFunction and SubmitEvidenceFunction (concurrency 2).',
              recommendation: 'Preserve 4-layer modular boundaries.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S06.md',
              bpId: 'REL04-BP04',
              bpTitle: 'Make mutating operations idempotent',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Low',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'server/application/evidenceService.ts:50-64,138-150 & dynamoDbRepository.ts:476-518 prevent duplicate records via SHA-256 contentHash + TransactWriteItems, without an Idempotency-Key header.',
              recommendation: 'Consider supporting an explicit Idempotency-Key header for client retries.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S07.md',
              bpId: 'REL05-BP01',
              bpTitle: 'Implement graceful degradation to transform applicable hard dependencies into soft dependencies',
              ledgerStatus: 'Partially Implemented',
              riskLevel: 'Medium',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'server/application/companyService.ts:84-120 and src/App.tsx:95-121 isolate AI/API failures via Promise.allSettled and demo-fallback; dynamoDbRepository.ts and cognitoJwtVerifier.ts lack circuit breakers or stale caches.',
              recommendation:
                'Add circuit breakers and stale-JWKS fallback for DynamoDB and Cognito/Bedrock calls.',
            },
          ],
        },
        {
          claimId: 'tl-aws-live',
          category: 'cancellation',
          promiseAreaLabel: 'Live AWS & Bedrock Deployment',
          promiseText:
            'AWS serverless deployment (ap-southeast-1) and Amazon Bedrock (amazon.nova-micro-v1:0) integration — explicitly documented as not yet provisioned.',
          readmeSource: 'README.md:49-50,153-156 · docs/DEPLOYMENT.md:3',
          classification: 'unverified',
          evidenceStrength: 'low',
          summaryFinding:
            'Unverified (3 Cannot Determine ledger rows): Zero AWS resources have been provisioned ($0.00 spend) and Bedrock remains mocked via MockAiAnalyzer; live metrics, credential audits, and incident escalation cannot be verified.',
          remediationEvidence: [
            'DynamoDBRepository, readHandler.ts, and submitHandler.ts are implemented and unit-tested with mocks (13 DynamoDB tests, 6 Lambda/SAM tests), not verified against live AWS.',
          ],
          ledgerRows: [
            {
              sourceFile: 'aws-well-architected-review-ledger/S01.md',
              bpId: 'SEC02-BP05',
              bpTitle: 'Audit and rotate credentials periodically',
              ledgerStatus: 'Cannot Determine',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:4 (not deployed) version-controls IAM and cognitoJwtVerifier.ts:100-111 handles JWKS rotation, but credential reports, Access Analyzer, and key rotation need live AWS account access.',
              recommendation: 'Run credential reports and Access Analyzer once deployed to AWS.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S19.md',
              bpId: 'OPS02-BP03',
              bpTitle: 'Regularly analyze workload metrics',
              ledgerStatus: 'Cannot Determine',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:4 and README.md:10 show the workload is not yet deployed; no live metrics exist to analyze.',
              recommendation: 'Establish metric review cadence after AWS deployment.',
            },
            {
              sourceFile: 'aws-well-architected-review-ledger/S12.md',
              bpId: 'OPS06-BP03',
              bpTitle: 'Define escalation paths',
              ledgerStatus: 'Cannot Determine',
              riskLevel: 'None',
              retrievalMethod: 'mcp_read',
              observedEvidence:
                'infra/template.yaml:4 (not deployed) and docs/ mention no on-call schedules, paging/ITSM escalation policies, or vendor SLAs.',
              recommendation: 'Define incident escalation paths and runbooks prior to production launch.',
            },
          ],
        },
      ],
    },
  },
};

export function buildTruLenseDemoCompany(
  snapshotKey: SelfAuditSnapshotKey = 'after',
): DemoCompany {
  const snapshot = TRULENSE_SELF_AUDIT.snapshots[snapshotKey];
  const mappedRowCount = countMappedLedgerRows(snapshot);

  return {
    id: TRULENSE_SELF_AUDIT.companyId,
    name: TRULENSE_SELF_AUDIT.companyName,
    slug: TRULENSE_SELF_AUDIT.slug,
    industry: TRULENSE_SELF_AUDIT.industry,
    tagline: TRULENSE_SELF_AUDIT.tagline,
    websiteDisplay: TRULENSE_SELF_AUDIT.websiteDisplay,
    isDemoData: false,
    evidenceSampleSize: mappedRowCount,
    lastUpdatedLabel: `${snapshot.label} · ${snapshot.runId}`,
    claims: toAdvertisedClaims(snapshot.claims),
    insights: [
      {
        id: 'tl-ins-1',
        polarity: 'positive',
        theme: 'Deterministic scoring & modular separation verified',
        quote:
          'SUS03-BP03 & REL03-BP01 Implemented: deterministic Promise Gap Score, SHA-256 deduplication, and 4-layer modular monolith boundaries.',
        sourcePlatform: 'aws-well-architected-review-ledger/S18.md · S32.md',
        dateLabel: '2026-11-28',
        linkedClaimCategory: 'pricing',
        trustTier: 'demo_verified_sample',
      },
      {
        id: 'tl-ins-2',
        polarity: 'positive',
        theme: 'Scoped DynamoDB IAM & CI SAM validation',
        quote:
          'SEC09-BP03 Implemented; cfn-lint, sam validate --lint, and sam build pass in GitHub Actions run 46128773992.',
        sourcePlatform: 'aws-well-architected-review-ledger/S03.md · S10.md',
        dateLabel: '2026-11-28',
        linkedClaimCategory: 'support',
        trustTier: 'demo_verified_sample',
      },
      {
        id: 'tl-ins-3',
        polarity: 'negative',
        theme: 'CloudWatch alarms lack SNS AlarmActions',
        quote:
          'OPS06-BP01 & REL06-BP03 (High risk): ReadErrorsAlarm and SubmitErrorsAlarm omit AlarmActions, SNS targets, and runbook links.',
        sourcePlatform: 'aws-well-architected-review-ledger/S12.md · S33.md',
        dateLabel: '2026-11-28',
        linkedClaimCategory: 'reliability',
        trustTier: 'demo_verified_sample',
      },
      {
        id: 'tl-ins-4',
        polarity: 'negative',
        theme: 'Live AWS & Bedrock controls remain unverified',
        quote:
          'SEC02-BP05, OPS02-BP03 & OPS06-BP03 Cannot Determine: zero AWS resources provisioned ($0.00 spend); Bedrock remains mocked.',
        sourcePlatform: 'aws-well-architected-review-ledger/S01.md · S19.md',
        dateLabel: '2026-11-28',
        linkedClaimCategory: 'cancellation',
        trustTier: 'demo_verified_sample',
      },
    ],
    aiSummaryNote:
      'Self-audit grounded in AWS Well-Architected Review ledger (20261128T100604Z-tl4e). Deterministic scoring, SHA-256 deduplication, and scoped IAM are implemented in code/IaC, while CloudWatch SNS AlarmActions, Access Analyzer CI checks, and live AWS/Bedrock deployment remain partial or unverified.',
  };
}

export function buildTruLenseEvidenceRecords(
  snapshotKey: SelfAuditSnapshotKey = 'after',
): EvidenceRecord[] {
  return toAuditEvidenceRecords(
    TRULENSE_SELF_AUDIT.companyId,
    TRULENSE_SELF_AUDIT.snapshots[snapshotKey],
  );
}
