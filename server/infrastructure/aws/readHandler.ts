import { randomUUID } from 'node:crypto';
import { CompanyService } from '../../application/companyService.ts';
import {
  AppError,
  NotFoundError,
  PayloadTooLargeError,
  UnauthorizedError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../domain/errors.ts';
import { createAiAnalyzerFromEnv } from '../ai/createAiAnalyzer.ts';
import { loadLambdaConfig } from '../config/envConfig.ts';
import { ConsoleJsonLogger, type StructuredLogger } from '../logging/logger.ts';
import { DynamoDBRepository } from '../persistence/dynamoDbRepository.ts';
import { decodeRouteParam, normalizeApiGatewayPath } from './normalizeApiGatewayPath.ts';

export interface ApiGatewayHttpEventV2 {
  rawPath?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    stage?: string;
    http?: {
      method?: string;
      path?: string;
    };
    authorizer?: {
      jwt?: {
        claims?: Record<string, string | undefined>;
      };
    };
  };
  queryStringParameters?: Record<string, string | undefined>;
  pathParameters?: Record<string, string | undefined>;
}

export interface ApiGatewayHttpResultV2 {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

/**
 * AWS Lambda adapter for public read endpoints (GET /api/v1/companies*).
 * Backed by DynamoDBRepository in AWS Lambda; accepts injected CompanyService for tests.
 */
export function createReadHandler(
  companyService: CompanyService,
  logger: StructuredLogger = new ConsoleJsonLogger(),
  authMode: 'cognito' | 'local-demo' = 'local-demo',
) {
  return async function handler(event: ApiGatewayHttpEventV2): Promise<ApiGatewayHttpResultV2> {
    const startedAt = performance.now();
    const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
    const rawPath = normalizeApiGatewayPath(event, '/');
    const requestId = randomUUID();
    let statusCode = 200;
    let errorCode: string | undefined;

    try {
      if (method === 'GET' && rawPath === '/api/v1/companies') {
        const q = event.queryStringParameters?.q;
        const data = await companyService.listCompanies(q);
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data, count: data.length }),
        };
      }

      const evidenceMatch = rawPath.match(/^\/api\/v1\/companies\/([^/]+)\/evidence$/);
      if (method === 'GET' && evidenceMatch) {
        const companyId = decodeRouteParam(evidenceMatch[1], 'companyId');
        const data = await companyService.getCompanyEvidence(companyId);
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data, count: data.length }),
        };
      }

      const scoreMatch = rawPath.match(/^\/api\/v1\/companies\/([^/]+)\/score$/);
      if (method === 'GET' && scoreMatch) {
        const companyId = decodeRouteParam(scoreMatch[1], 'companyId');
        const data = await companyService.getCompanyScore(companyId);
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data }),
        };
      }

      const analysisMatch = rawPath.match(/^\/api\/v1\/companies\/([^/]+)\/analysis$/);
      if (method === 'GET' && analysisMatch) {
        const companyId = decodeRouteParam(analysisMatch[1], 'companyId');
        const data = await companyService.getCompanyAnalysis(companyId);
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data }),
        };
      }

      const extractClaimsMatch = rawPath.match(
        /^\/api\/v1\/companies\/([^/]+)\/extract-claims$/,
      );
      if (method === 'POST' && extractClaimsMatch) {
        if (authMode === 'cognito') {
          const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
          if (!sub || sub.trim().length === 0) {
            throw new UnauthorizedError('Authenticated Cognito JWT subject is required.');
          }
        }
        const contentType =
          event.headers?.['content-type'] ?? event.headers?.['Content-Type'] ?? '';
        if (!contentType.toLowerCase().includes('application/json')) {
          throw new UnsupportedMediaTypeError();
        }
        const rawBody = event.body ?? '';
        const decoded = event.isBase64Encoded
          ? Buffer.from(rawBody, 'base64').toString('utf8')
          : rawBody;
        if (Buffer.byteLength(decoded, 'utf8') > 16 * 1024) {
          throw new PayloadTooLargeError('Request payload exceeds 16 KB limit.');
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(decoded);
        } catch {
          throw new ValidationError('Malformed JSON payload.');
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new ValidationError('Request body must be a JSON object.');
        }
        const payload = parsed as Record<string, unknown>;
        const companyId = decodeRouteParam(extractClaimsMatch[1], 'companyId');
        const data = await companyService.extractCompanyClaims(companyId, {
          pageContent: payload.pageContent,
          sourceLabel: payload.sourceLabel,
        });
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data }),
        };
      }

      const profileMatch = rawPath.match(/^\/api\/v1\/companies\/([^/]+)$/);
      if (method === 'GET' && profileMatch) {
        const companyId = decodeRouteParam(profileMatch[1], 'companyId');
        const data = await companyService.getCompanyProfile(companyId);
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data }),
        };
      }

      throw new NotFoundError(`Route ${method} ${rawPath} not found.`);
    } catch (error) {
      if (error instanceof AppError) {
        statusCode = error.statusCode;
        errorCode = error.code;
        return {
          statusCode: error.statusCode,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ error: { code: error.code, message: error.message } }),
        };
      }
      statusCode = 500;
      errorCode = 'INTERNAL_ERROR';
      return {
        statusCode: 500,
        headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
        }),
      };
    } finally {
      logger.logRequest({
        timestamp: new Date().toISOString(),
        level: statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info',
        requestId,
        method,
        route: rawPath,
        statusCode,
        latencyMs: performance.now() - startedAt,
        errorCode,
      });
    }
  };
}

let cachedDefaultHandler:
  | ((event: ApiGatewayHttpEventV2) => Promise<ApiGatewayHttpResultV2>)
  | null = null;

export function createDynamoDbReadHandler(
  env: NodeJS.ProcessEnv = process.env,
  logger: StructuredLogger = new ConsoleJsonLogger(),
) {
  const config = loadLambdaConfig(env);
  const repository = new DynamoDBRepository({
    tableName: config.tableName,
    region: config.awsRegion,
  });
  return createReadHandler(
    new CompanyService(repository, repository, createAiAnalyzerFromEnv(env)),
    logger,
    config.authMode,
  );
}

export async function handler(event: ApiGatewayHttpEventV2): Promise<ApiGatewayHttpResultV2> {
  if (!cachedDefaultHandler) {
    cachedDefaultHandler = createDynamoDbReadHandler();
  }
  return cachedDefaultHandler(event);
}
