import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CompanyService } from '../../application/companyService.ts';
import { EvidenceService, type SubmitEvidenceInput } from '../../application/evidenceService.ts';
import {
  AppError,
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../domain/errors.ts';
import {
  type AuthMode,
  requireContributorAuth,
  requireModeratorAuth,
} from '../auth/authMiddleware.ts';
import type { CognitoJwtVerifier } from '../auth/cognitoJwtVerifier.ts';
import { decodeRouteParam } from '../aws/normalizeApiGatewayPath.ts';
import { ConsoleJsonLogger, type StructuredLogger } from '../logging/logger.ts';

const MAX_BODY_BYTES = 16 * 1024; // 16 KB cap

export interface AppDependencies {
  companyService: CompanyService;
  evidenceService: EvidenceService;
  allowedOrigin?: string;
  authMode?: AuthMode;
  jwtVerifier?: CognitoJwtVerifier;
  nodeEnv?: string;
  logger?: StructuredLogger;
}

function setSecurityHeaders(
  res: ServerResponse,
  allowedOrigin: string,
  isProduction: boolean,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cache-Control', 'no-store');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const contentType = req.headers['content-type'] ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new UnsupportedMediaTypeError();
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError('Request payload exceeds 16 KB limit.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new ValidationError('Request body cannot be empty.');
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ValidationError('Request body must be a JSON object.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new ValidationError('Malformed JSON payload.');
  }
}

export function createApp(deps: AppDependencies) {
  const allowedOrigin = deps.allowedOrigin ?? 'http://localhost:5173';
  const authMode = deps.authMode ?? 'local-demo';
  const nodeEnv = deps.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const logger = deps.logger ?? new ConsoleJsonLogger();

  return async function handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const startedAt = performance.now();
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    setSecurityHeaders(res, allowedOrigin, nodeEnv === 'production');

    const method = (req.method ?? 'GET').toUpperCase();
    let route = '/';
    let loggedStatus = 200;
    let errorCode: string | undefined;

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      logger.logRequest({
        timestamp: new Date().toISOString(),
        level: 'info',
        requestId,
        method,
        route: 'OPTIONS',
        statusCode: 204,
        latencyMs: performance.now() - startedAt,
      });
      return;
    }

    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pathname = url.pathname.replace(/\/+$/, '') || '/';
      route = pathname;

      if (method === 'GET' && pathname === '/api/v1/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'trulense-api',
          mode: 'local-phase2',
          authMode,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/v1/companies') {
        const q = url.searchParams.get('q') ?? undefined;
        const companies = await deps.companyService.listCompanies(q);
        sendJson(res, 200, { data: companies, count: companies.length });
        return;
      }

      const companyEvidenceMatch = pathname.match(/^\/api\/v1\/companies\/([^/]+)\/evidence$/);
      if (method === 'GET' && companyEvidenceMatch) {
        const companyId = decodeRouteParam(companyEvidenceMatch[1], 'companyId');
        const evidence = await deps.companyService.getCompanyEvidence(companyId);
        sendJson(res, 200, { data: evidence, count: evidence.length });
        return;
      }

      const companyScoreMatch = pathname.match(/^\/api\/v1\/companies\/([^/]+)\/score$/);
      if (method === 'GET' && companyScoreMatch) {
        const companyId = decodeRouteParam(companyScoreMatch[1], 'companyId');
        const score = await deps.companyService.getCompanyScore(companyId);
        sendJson(res, 200, { data: score });
        return;
      }

      const companyAnalysisMatch = pathname.match(/^\/api\/v1\/companies\/([^/]+)\/analysis$/);
      if (method === 'GET' && companyAnalysisMatch) {
        const companyId = decodeRouteParam(companyAnalysisMatch[1], 'companyId');
        const analysis = await deps.companyService.getCompanyAnalysis(companyId);
        sendJson(res, 200, { data: analysis });
        return;
      }

      const companyExtractClaimsMatch = pathname.match(
        /^\/api\/v1\/companies\/([^/]+)\/extract-claims$/,
      );
      if (method === 'POST' && companyExtractClaimsMatch) {
        await requireContributorAuth(req, {
          mode: authMode,
          jwtVerifier: deps.jwtVerifier,
          nodeEnv,
        });
        const companyId = decodeRouteParam(companyExtractClaimsMatch[1], 'companyId');
        const body = await readJsonBody(req);
        const result = await deps.companyService.extractCompanyClaims(companyId, {
          pageContent: body.pageContent,
          sourceLabel: body.sourceLabel,
        });
        sendJson(res, 200, { data: result });
        return;
      }

      const companyProfileMatch = pathname.match(/^\/api\/v1\/companies\/([^/]+)$/);
      if (method === 'GET' && companyProfileMatch) {
        const companyId = decodeRouteParam(companyProfileMatch[1], 'companyId');
        const company = await deps.companyService.getCompanyProfile(companyId);
        sendJson(res, 200, { data: company });
        return;
      }

      if (method === 'POST' && pathname === '/api/v1/evidence') {
        const auth = await requireContributorAuth(req, {
          mode: authMode,
          jwtVerifier: deps.jwtVerifier,
          nodeEnv,
        });
        const body = await readJsonBody(req);
        const saved = await deps.evidenceService.submitEvidence(
          body as unknown as SubmitEvidenceInput,
        );
        loggedStatus = 201;
        sendJson(res, 201, {
          data: saved,
          meta: { submittedByMode: auth.mode },
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/v1/moderation/evidence') {
        await requireModeratorAuth(req, {
          mode: authMode,
          jwtVerifier: deps.jwtVerifier,
          nodeEnv,
        });
        const pending = await deps.evidenceService.listPendingEvidence();
        sendJson(res, 200, { data: pending, count: pending.length });
        return;
      }

      const moderationDecisionMatch = pathname.match(
        /^\/api\/v1\/moderation\/evidence\/([^/]+)\/([^/]+)\/decision$/,
      );
      if (method === 'POST' && moderationDecisionMatch) {
        const auth = await requireModeratorAuth(req, {
          mode: authMode,
          jwtVerifier: deps.jwtVerifier,
          nodeEnv,
        });
        const companyId = decodeRouteParam(moderationDecisionMatch[1], 'companyId');
        const evidenceId = decodeRouteParam(moderationDecisionMatch[2], 'evidenceId');
        const body = await readJsonBody(req);
        const updated = await deps.evidenceService.moderateEvidence({
          companyId,
          evidenceId,
          action: body.action,
          reason: body.reason,
          moderatorSub: auth.sub,
        });
        sendJson(res, 200, {
          data: updated,
          meta: { moderatedBy: auth.sub, mode: auth.mode },
        });
        return;
      }

      throw new NotFoundError(`Route ${method} ${pathname} not found.`);
    } catch (error) {
      if (error instanceof AppError) {
        loggedStatus = error.statusCode;
        errorCode = error.code;
        sendJson(res, error.statusCode, {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        });
        return;
      }

      // Never leak internal stack traces or submitted private content in error responses or logs
      loggedStatus = 500;
      errorCode = 'INTERNAL_ERROR';
      sendJson(res, 500, {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        },
      });
    } finally {
      const level = loggedStatus >= 500 ? 'error' : loggedStatus >= 400 ? 'warn' : 'info';
      logger.logRequest({
        timestamp: new Date().toISOString(),
        level,
        requestId,
        method,
        route,
        statusCode: loggedStatus,
        latencyMs: performance.now() - startedAt,
        errorCode,
      });
    }
  };
}
