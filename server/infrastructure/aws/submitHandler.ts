import { randomUUID } from 'node:crypto';
import { EvidenceService, type SubmitEvidenceInput } from '../../application/evidenceService.ts';
import {
  AppError,
  PayloadTooLargeError,
  UnauthorizedError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../domain/errors.ts';
import { loadLambdaConfig } from '../config/envConfig.ts';
import { ConsoleJsonLogger, type StructuredLogger } from '../logging/logger.ts';
import { DynamoDBRepository } from '../persistence/dynamoDbRepository.ts';
import { normalizeApiGatewayPath } from './normalizeApiGatewayPath.ts';
import type { ApiGatewayHttpResultV2 } from './readHandler.ts';

export interface ApiGatewayAuthorizedEventV2 {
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
}

const MAX_BODY_BYTES = 16 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

/**
 * AWS Lambda adapter for authenticated evidence submissions (POST /api/v1/evidence).
 * Requires API Gateway Cognito JWT Authorizer claims (`sub`) and uses DynamoDBRepository.
 */
export function createSubmitHandler(
  evidenceService: EvidenceService,
  logger: StructuredLogger = new ConsoleJsonLogger(),
) {
  return async function handler(
    event: ApiGatewayAuthorizedEventV2,
  ): Promise<ApiGatewayHttpResultV2> {
    const startedAt = performance.now();
    const method = (event.requestContext?.http?.method ?? 'POST').toUpperCase();
    const rawPath = normalizeApiGatewayPath(event, '/api/v1/evidence');
    const requestId = randomUUID();
    let statusCode = 201;
    let errorCode: string | undefined;

    try {
      const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
      if (!sub || sub.trim().length === 0) {
        throw new UnauthorizedError('Authenticated Cognito JWT subject is required.');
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
      if (Buffer.byteLength(decoded, 'utf8') > MAX_BODY_BYTES) {
        throw new PayloadTooLargeError('Request payload exceeds 16 KB limit.');
      }
      if (!decoded.trim()) {
        throw new ValidationError('Request body cannot be empty.');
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

      const saved = await evidenceService.submitEvidence(parsed as SubmitEvidenceInput);
      return {
        statusCode: 201,
        headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
        body: JSON.stringify({ data: saved, meta: { submittedByMode: 'cognito' } }),
      };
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
  | ((event: ApiGatewayAuthorizedEventV2) => Promise<ApiGatewayHttpResultV2>)
  | null = null;

export function createDynamoDbSubmitHandler(
  env: NodeJS.ProcessEnv = process.env,
  logger: StructuredLogger = new ConsoleJsonLogger(),
) {
  const config = loadLambdaConfig(env);
  const repository = new DynamoDBRepository({
    tableName: config.tableName,
    region: config.awsRegion,
  });
  return createSubmitHandler(new EvidenceService(repository, repository), logger);
}

export async function handler(
  event: ApiGatewayAuthorizedEventV2,
): Promise<ApiGatewayHttpResultV2> {
  if (!cachedDefaultHandler) {
    cachedDefaultHandler = createDynamoDbSubmitHandler();
  }
  return cachedDefaultHandler(event);
}
