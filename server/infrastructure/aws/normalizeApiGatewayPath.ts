import { ValidationError } from '../../domain/errors.ts';

export interface ApiGatewayPathEvent {
  rawPath?: string;
  requestContext?: {
    stage?: string;
    http?: {
      path?: string;
    };
  };
}

const KNOWN_STAGE_PREFIXES = new Set(['v1']);

/**
 * Strips an API Gateway HTTP API stage prefix (e.g. `/v1/api/v1/companies` -> `/api/v1/companies`)
 * without double-stripping, without stripping `$default` or non-API paths, and while preserving
 * any query string if present.
 */
export function stripApiGatewayStagePrefix(rawPath: string, stage?: string): string {
  const qIndex = rawPath.indexOf('?');
  const pathOnly = qIndex >= 0 ? rawPath.slice(0, qIndex) : rawPath;
  const query = qIndex >= 0 ? rawPath.slice(qIndex) : '';

  const normalized = pathOnly.replace(/\/+$/, '') || '/';
  const cleanStage = stage?.trim();

  if (cleanStage && cleanStage !== '$default') {
    const stagePrefix = `/${cleanStage}`;
    if (normalized === stagePrefix) {
      return `/${query}`;
    }
    if (normalized.startsWith(`${stagePrefix}/api/`)) {
      return `${normalized.slice(stagePrefix.length)}${query}`;
    }
    return `${normalized}${query}`;
  }

  for (const knownStage of KNOWN_STAGE_PREFIXES) {
    const stagePrefix = `/${knownStage}`;
    if (normalized.startsWith(`${stagePrefix}/api/`)) {
      return `${normalized.slice(stagePrefix.length)}${query}`;
    }
  }

  return `${normalized}${query}`;
}

export function normalizeApiGatewayPath(
  event: ApiGatewayPathEvent,
  defaultPath = '/',
): string {
  const candidate = event.rawPath ?? event.requestContext?.http?.path ?? defaultPath;
  return stripApiGatewayStagePrefix(candidate, event.requestContext?.stage);
}

/**
 * Safely decodes a URL route parameter, throwing a client-facing ValidationError (HTTP 400)
 * on malformed percent-encoding while preserving genuine non-URIError failures as HTTP 500.
 */
export function decodeRouteParam(rawValue: string, paramName = 'route parameter'): string {
  try {
    return decodeURIComponent(rawValue);
  } catch (error) {
    if (error instanceof URIError) {
      throw new ValidationError(`Malformed URL encoding in ${paramName}.`);
    }
    throw error;
  }
}
