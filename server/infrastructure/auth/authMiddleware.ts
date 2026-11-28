import type { IncomingMessage } from 'node:http';
import { AppError, UnauthorizedError } from '../../domain/errors.ts';
import { CognitoJwtVerifier } from './cognitoJwtVerifier.ts';

export type AuthMode = 'local-demo' | 'cognito';

export interface AuthContext {
  authenticated: boolean;
  sub: string;
  mode: AuthMode;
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
    };
  }

  return {
    authenticated: true,
    sub: 'local-demo-contributor',
    mode: 'local-demo',
  };
}
