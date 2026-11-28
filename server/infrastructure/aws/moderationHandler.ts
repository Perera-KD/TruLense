import { randomUUID } from 'node:crypto';
import { EvidenceService } from '../../application/evidenceService.ts';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  UnauthorizedError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../domain/errors.ts';
import { MODERATORS_GROUP } from '../auth/authMiddleware.ts';
import { loadLambdaConfig } from '../config/envConfig.ts';
import { ConsoleJsonLogger, type StructuredLogger } from '../logging/logger.ts';
import { DynamoDBRepository } from '../persistence/dynamoDbRepository.ts';
import { decodeRouteParam, normalizeApiGatewayPath } from './normalizeApiGatewayPath.ts';
import type { ApiGatewayHttpResultV2 } from './readHandler.ts';
import type { ApiGatewayAuthorizedEventV2 } from './submitHandler.ts';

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
 * Parses Cognito `cognito:groups` claim from API Gateway HTTP API JWT authorizer context.
 * API Gateway may serialize array claims as stringified brackets (`"[moderators]"`),
 * comma/space-delimited strings, or arrays.
 */
export function parseCognitoGroupsClaim(rawGroups: unknown): string[] {
  if (Array.isArray(rawGroups)) {
    return rawGroups.filter((g): g is string => typeof g === 'string' && g.trim().length > 0);
  }
  if (typeof rawGroups !== 'string') {
    return [];
  }
  const trimmed = rawGroups.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(/[\s,]+/)
      .map((s) => s.replace(/^["']|["']$/g, '').trim())
      .filter(Boolean);
  }

  return trimmed
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * AWS Lambda adapter for moderator-only evidence verification endpoints:
 * - GET /api/v1/moderation/evidence
 * - POST /api/v1/moderation/evidence/{companyId}/{evidenceId}/decision
 *
 * Enforces Cognito JWT subject (`sub`) AND `moderators` group membership server-side.
 */
export function createModerationHandler(
  evidenceService: EvidenceService,
  logger: StructuredLogger = new ConsoleJsonLogger(),
) {
  return async function handler(
    event: ApiGatewayAuthorizedEventV2,
  ): Promise<ApiGatewayHttpResultV2> {
    const startedAt = performance.now();
    const method = (event.requestContext?.http?.method ?? 'GET').toUpperCase();
    const rawPath = normalizeApiGatewayPath(event, '/api/v1/moderation/evidence');
    const requestId = randomUUID();
    let statusCode = 200;
    let errorCode: string | undefined;

    try {
      const claims = event.requestContext?.authorizer?.jwt?.claims;
      const sub = claims?.sub;
      if (!sub || sub.trim().length === 0) {
        throw new UnauthorizedError('Authenticated Cognito JWT subject is required.');
      }

      const groups = parseCognitoGroupsClaim(claims?.['cognito:groups']);
      if (!groups.includes(MODERATORS_GROUP)) {
        throw new ForbiddenError('Moderator role (Cognito moderators group) is required.');
      }

      if (method === 'GET' && rawPath === '/api/v1/moderation/evidence') {
        const pending = await evidenceService.listPendingEvidence();
        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({ data: pending, count: pending.length }),
        };
      }

      const decisionMatch = rawPath.match(
        /^\/api\/v1\/moderation\/evidence\/([^/]+)\/([^/]+)\/decision$/,
      );
      if (method === 'POST' && decisionMatch) {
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

        const payload = parsed as Record<string, unknown>;
        const updated = await evidenceService.moderateEvidence({
          companyId: decodeRouteParam(decisionMatch[1], 'companyId'),
          evidenceId: decodeRouteParam(decisionMatch[2], 'evidenceId'),
          action: payload.action,
          reason: payload.reason,
          moderatorSub: sub,
        });

        return {
          statusCode: 200,
          headers: { ...SECURITY_HEADERS, 'X-Request-Id': requestId },
          body: JSON.stringify({
            data: updated,
            meta: { moderatedBy: sub, mode: 'cognito' },
          }),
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
          body: JSON.stringify({
            error: {
              code: error.code,
              message: error.message,
              ...(error.details ? { details: error.details } : {}),
            },
          }),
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
      const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
      logger.logRequest({
        timestamp: new Date().toISOString(),
        level,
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

let cachedHandler: ((event: ApiGatewayAuthorizedEventV2) => Promise<ApiGatewayHttpResultV2>) | null =
  null;

export async function handler(
  event: ApiGatewayAuthorizedEventV2,
): Promise<ApiGatewayHttpResultV2> {
  if (!cachedHandler) {
    const config = loadLambdaConfig();
    const repo = new DynamoDBRepository({
      tableName: config.tableName,
      region: config.awsRegion,
    });
    cachedHandler = createModerationHandler(new EvidenceService(repo, repo));
  }
  return cachedHandler(event);
}
