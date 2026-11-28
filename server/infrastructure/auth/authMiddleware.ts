import type { IncomingMessage } from 'node:http';
import { AppError, ForbiddenError, UnauthorizedError } from '../../domain/errors.ts';
import { CognitoJwtVerifier } from './cognitoJwtVerifier.ts';

export type AuthMode = 'local-demo' | 'cognito';

export const MODERATORS_GROUP = 'moderators';

export interface AuthContext {
  authenticated: boolean;
  sub: string;
  mode: AuthMode;
  groups: string[];
}

export interface AuthConfig {
  mode: AuthMode;
  jwtVerifier?: CognitoJwtVerifier;
  nodeEnv?: string;
}

/**
 * Authentication boundary for write operations (POST /api/v1/evidence).
 * - Public GET routes remain accessible without authentication.
 * - Production (`NODE_ENV=production`) fails closed if AUTH_MODE is not `cognito`.
 * - In `cognito` mode, cryptographic RS256 JWKS verification is mandatory.
 */
export async function requireContributorAuth(
  req: IncomingMessage,
  config: AuthConfig,
): Promise<AuthContext> {
  if (config.nodeEnv === 'production' && config.mode !== 'cognito') {
    throw new AppError(
      500,
      'AUTH_MISCONFIGURED',
      'Production environment requires AUTH_MODE=cognito.',
    );
  }

  if (config.mode === 'cognito') {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Bearer token required.');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Invalid Bearer token.');
    }
    if (!config.jwtVerifier) {
      throw new AppError(
        500,
        'AUTH_MISCONFIGURED',
        'Cognito JWT verifier is not configured.',
      );
    }

    const claims = await config.jwtVerifier.verifyToken(token);
    return {
      authenticated: true,
      sub: claims.sub,
      mode: 'cognito',
      groups: claims.groups,
    };
  }

  const demoRole = req.headers['x-trulense-demo-role'];
  const groups = demoRole === 'moderator' ? [MODERATORS_GROUP] : [];

  return {
    authenticated: true,
    sub: demoRole === 'moderator' ? 'local-demo-moderator' : 'local-demo-contributor',
    mode: 'local-demo',
    groups,
  };
}

/**
 * Authorization boundary for moderator-only operations (review queue & approve/reject).
 * Strictly enforces Cognito `moderators` group membership server-side.
 */
export async function requireModeratorAuth(
  req: IncomingMessage,
  config: AuthConfig,
): Promise<AuthContext> {
  const auth = await requireContributorAuth(req, config);
  if (!auth.groups.includes(MODERATORS_GROUP)) {
    throw new ForbiddenError('Moderator role (Cognito moderators group) is required.');
  }
  return auth;
}
