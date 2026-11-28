// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { build as esbuildBundle } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import { DEMO_COMPANIES } from '../../shared/data/demoCompanies.ts';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import {
  createDynamoDbReadHandler,
  createReadHandler,
} from '../infrastructure/aws/readHandler.ts';
import {
  createDynamoDbSubmitHandler,
  createSubmitHandler,
} from '../infrastructure/aws/submitHandler.ts';
import { ConfigurationError } from '../infrastructure/config/envConfig.ts';
import { ConsoleJsonLogger } from '../infrastructure/logging/logger.ts';
import { DynamoDBRepository } from '../infrastructure/persistence/dynamoDbRepository.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';

describe('Lambda adapters & SAM template readiness', () => {
  const silentLogger = new ConsoleJsonLogger(() => {});

  it('readHandler serves companies and enforces security headers', async () => {
    const store = new LocalJsonStore(null);
    const handler = createReadHandler(new CompanyService(store, store), silentLogger);

    const res = await handler({
      rawPath: '/api/v1/companies',
      requestContext: { http: { method: 'GET' } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['X-Frame-Options']).toBe('DENY');
    const body = JSON.parse(res.body) as { count: number };
    expect(body.count).toBe(5);
  });

  it('submitHandler enforces Cognito JWT sub claim and validates payload', async () => {
    const store = new LocalJsonStore(null);
    const handler = createSubmitHandler(new EvidenceService(store, store), silentLogger);

    const unauth = await handler({
      rawPath: '/api/v1/evidence',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
      requestContext: { http: { method: 'POST' } },
    });
    expect(unauth.statusCode).toBe(401);

    const ok = await handler({
      rawPath: '/api/v1/evidence',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        companyId: 'comp-cloudpulse',
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: 'Unexpected overage billing appeared after the first billing cycle.',
      }),
      requestContext: {
        http: { method: 'POST' },
        authorizer: { jwt: { claims: { sub: 'cognito-user-123' } } },
      },
    });
    expect(ok.statusCode).toBe(201);
  });

  it('readHandler and submitHandler work with DynamoDBRepository through repository interfaces', async () => {
    const [companyItem] = DynamoDBRepository.toCompanyItems(DEMO_COMPANIES[0]);
    const send = vi.fn(async (command: unknown) => {
      if (command instanceof QueryCommand) {
        if (command.input.IndexName === 'GSI1') {
          return { Items: [companyItem] };
        }
        return { Items: [] };
      }
      if (command instanceof GetCommand) {
        if (command.input.Key?.SK === 'METADATA') {
          return { Item: companyItem };
        }
        return { Item: undefined };
      }
      if (command instanceof TransactWriteCommand || command instanceof UpdateCommand) {
        return {};
      }
      throw new Error('Unexpected command');
    });

    const repo = new DynamoDBRepository({
      tableName: 'trulense-core-dev',
      docClient: { send },
    });

    const read = createReadHandler(new CompanyService(repo, repo), silentLogger);
    const listRes = await read({
      rawPath: '/api/v1/companies',
      requestContext: { http: { method: 'GET' } },
    });
    expect(listRes.statusCode).toBe(200);
    expect((JSON.parse(listRes.body) as { count: number }).count).toBe(1);

    const submit = createSubmitHandler(new EvidenceService(repo, repo), silentLogger);
    const submitRes = await submit({
      rawPath: '/api/v1/evidence',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        companyId: DEMO_COMPANIES[0].id,
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'negative',
        description: 'Unexpected overage billing appeared after the first billing cycle.',
      }),
      requestContext: {
        http: { method: 'POST' },
        authorizer: { jwt: { claims: { sub: 'cognito-user-123' } } },
      },
    });
    expect(submitRes.statusCode).toBe(201);
  });

  it('Lambda factories fail fast when required environment variables are missing', () => {
    expect(() => createDynamoDbReadHandler({})).toThrow(ConfigurationError);
    expect(() => createDynamoDbSubmitHandler({})).toThrow(ConfigurationError);
  });

  it('SAM template handlers and EntryPoints exist, LogGroups have 7-day retention, and IAM avoids wildcards', () => {
    const templatePath = resolve(process.cwd(), 'infra/template.yaml');
    const template = readFileSync(templatePath, 'utf8');

    // Every Handler: reference resolves to an existing .ts file from repo root (CodeUri: ../)
    const handlerMatches = [...template.matchAll(/Handler:\s*([^\s]+)/g)];
    expect(handlerMatches.length).toBeGreaterThanOrEqual(2);
    for (const match of handlerMatches) {
      const handlerRef = match[1]; // e.g. server/infrastructure/aws/readHandler.handler
      const moduleRelPath = handlerRef.replace(/\.handler$/, '.ts');
      const fullPath = resolve(process.cwd(), moduleRelPath);
      expect(existsSync(fullPath)).toBe(true);
    }

    // Every esbuild EntryPoints item resolves to an existing .ts file
    const entryMatches = [...template.matchAll(/EntryPoints:\s*\n\s*-\s*([^\s]+)/g)];
    expect(entryMatches.length).toBeGreaterThanOrEqual(2);
    for (const match of entryMatches) {
      expect(existsSync(resolve(process.cwd(), match[1]))).toBe(true);
    }

    // Security & cost-control assertions
    expect(template).toContain('BuildMethod: esbuild');
    expect(template).toContain('RetentionInDays: 7');
    expect(template).toContain('BillingMode: PAY_PER_REQUEST');
    expect(template).toContain('TruLenseMonthlyBudget');
    expect(template).toContain('ReadErrorsAlarm');
    expect(template).toContain('SubmitErrorsAlarm');
    expect(template).not.toMatch(/Action:\s*'\*'/);
    expect(template).not.toMatch(/Resource:\s*'\*'/);

    // Verify prod-only PITR, public GET routes (including /analysis), and Cognito authorizer on POST /api/v1/evidence
    expect(template).toContain('PointInTimeRecoveryEnabled: !If [IsProd, true, false]');
    expect(template).toContain('Path: /api/v1/companies/{companyId}/analysis');
    expect(template).toContain('Authorizer: CognitoAuthorizer');
    expect(template).toContain('AUTH_MODE: cognito');

    // Verify explicit IAM permission statements for ReadCompaniesFunction & SubmitEvidenceFunction
    const readBlock = template.slice(
      template.indexOf('ReadCompaniesFunction:'),
      template.indexOf('ReadCompaniesLogGroup:'),
    );
    expect(readBlock).toContain('- dynamodb:GetItem');
    expect(readBlock).toContain('- dynamodb:Query');
    expect(readBlock).toContain('!GetAtt TruLenseCoreTable.Arn');
    expect(readBlock).toContain('${TruLenseCoreTable.Arn}/index/GSI1');
    expect(readBlock).not.toContain('dynamodb:PutItem');
    expect(readBlock).not.toContain('dynamodb:Scan');

    const submitBlock = template.slice(
      template.indexOf('SubmitEvidenceFunction:'),
      template.indexOf('SubmitEvidenceLogGroup:'),
    );
    expect(submitBlock).toContain('- dynamodb:GetItem');
    expect(submitBlock).toContain('- dynamodb:PutItem');
    expect(submitBlock).toContain('- dynamodb:UpdateItem');
    expect(submitBlock).toContain('- dynamodb:ConditionCheckItem');
    expect(submitBlock).toContain('- dynamodb:TransactWriteItems');
    expect(submitBlock).toContain('Resource: !GetAtt TruLenseCoreTable.Arn');
    expect(submitBlock).not.toContain('dynamodb:DeleteItem');
    expect(submitBlock).not.toContain('dynamodb:Scan');

    // Verify Cognito Hosted UI OAuth2 PKCE configuration matches authService.ts
    const authServiceSrc = readFileSync(
      resolve(process.cwd(), 'src/services/authService.ts'),
      'utf8',
    );
    expect(authServiceSrc).toContain("response_type: 'code'");
    expect(authServiceSrc).toContain("scope: 'openid email'");
    expect(template).toContain('Type: AWS::Cognito::UserPoolDomain');
    expect(template).toContain('GenerateSecret: false');
    expect(template).toContain('AllowedOAuthFlowsUserPoolClient: true');
    expect(template).toContain('AllowedOAuthFlows:\n        - code');
    expect(template).toContain('AllowedOAuthScopes:\n        - openid\n        - email');
    expect(template).toContain('SupportedIdentityProviders:\n        - COGNITO');
    expect(template).toContain('CallbackURLs:\n        - !Ref CognitoCallbackUrl');
    expect(template).toContain('LogoutURLs:\n        - !Ref CognitoLogoutUrl');
    expect(template).toContain('CognitoHostedUiDomain:');

    // Verify ReadCompaniesFunction concurrency cap, conditional SNS alarms, and prod SAM Rules
    expect(readBlock).toContain('ReservedConcurrentExecutions: !If');
    expect(readBlock).toContain('- !Ref ReadReservedConcurrentExecutions');
    expect(template).toContain('TruLenseAlarmTopic:');
    expect(template).toContain('Condition: HasAlarmEmail');
    expect(template).toContain('AlarmActions: !If');
    expect(template).toContain('ProdSecurityRequirements:');
    expect(template).toContain('BudgetAlertEmail must be provided when EnvironmentName is prod.');
  });

  it('bundles both Lambda handlers with esbuild and executes the compiled CJS artifacts', async () => {
    const outDir = resolve(process.cwd(), 'dist-lambda');
    await esbuildBundle({
      entryPoints: [
        resolve(process.cwd(), 'server/infrastructure/aws/readHandler.ts'),
        resolve(process.cwd(), 'server/infrastructure/aws/submitHandler.ts'),
      ],
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      outdir: outDir,
      outExtension: { '.js': '.cjs' },
    });

    const require = createRequire(import.meta.url);
    const bundledRead = require(resolve(outDir, 'readHandler.cjs')) as {
      handler: (event: unknown) => Promise<{ statusCode: number; body: string }>;
      createReadHandler: typeof createReadHandler;
    };
    const bundledSubmit = require(resolve(outDir, 'submitHandler.cjs')) as {
      handler: (event: unknown) => Promise<{ statusCode: number; body: string }>;
      createSubmitHandler: typeof createSubmitHandler;
    };

    expect(typeof bundledRead.handler).toBe('function');
    expect(typeof bundledSubmit.handler).toBe('function');

    // Bundled default handler fails fast when TABLE_NAME is not configured
    await expect(bundledRead.handler({})).rejects.toThrow('TABLE_NAME');

    // Bundled createReadHandler executes API Gateway v2 events cleanly
    const store = new LocalJsonStore(null);
    const readFn = bundledRead.createReadHandler(new CompanyService(store, store), silentLogger);
    const readRes = await readFn({
      rawPath: '/api/v1/companies',
      requestContext: { http: { method: 'GET' } },
    });
    expect(readRes.statusCode).toBe(200);
    expect((JSON.parse(readRes.body) as { count: number }).count).toBe(5);
  });
});
