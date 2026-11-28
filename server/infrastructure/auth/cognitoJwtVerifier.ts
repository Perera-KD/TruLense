import { createPublicKey, createVerify, type webcrypto } from 'node:crypto';
import { UnauthorizedError } from '../../domain/errors.ts';

export interface CognitoJwtConfig {
  issuer: string;
  clientId: string;
  jwksTtlMs?: number;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
}

export interface VerifiedJwtClaims {
  sub: string;
  tokenUse: 'id' | 'access';
  issuer: string;
  exp: number;
  groups: string[];
}

interface JwkWithKid extends webcrypto.JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
}

interface JwksResponse {
  keys?: JwkWithKid[];
}

function decodeBase64UrlJson<T>(segment: string, label: string): T {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    throw new UnauthorizedError(`Malformed JWT ${label}.`);
  }
}

/**
 * Verifies Amazon Cognito RS256 JWTs cryptographically against the User Pool JWKS endpoint.
 * Supports in-memory JWKS caching and safe key-rotation refresh on unknown `kid`.
 */
export class CognitoJwtVerifier {
  private readonly issuer: string;
  private readonly clientId: string;
  private readonly jwksUrl: string;
  private readonly jwksTtlMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;

  private cachedKeys = new Map<string, JwkWithKid>();
  private cacheExpiresAt = 0;
  private lastForcedRefreshAt = 0;

  constructor(config: CognitoJwtConfig) {
    this.issuer = config.issuer.replace(/\/+$/, '');
    this.clientId = config.clientId;
    this.jwksUrl = `${this.issuer}/.well-known/jwks.json`;
    this.jwksTtlMs = config.jwksTtlMs ?? 5 * 60 * 1000;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.nowMs = config.nowMs ?? (() => Date.now());
  }

  private async fetchJwks(forceRefresh = false): Promise<void> {
    const now = this.nowMs();
    if (!forceRefresh && now < this.cacheExpiresAt && this.cachedKeys.size > 0) {
      return;
    }
    // Rate-limit forced refreshes (key rotation) to once per 10 seconds to prevent JWKS flood DoS
    if (forceRefresh && now - this.lastForcedRefreshAt < 10_000) {
      return;
    }
    if (forceRefresh) {
      this.lastForcedRefreshAt = now;
    }

    const res = await this.fetchImpl(this.jwksUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new UnauthorizedError('Unable to retrieve Cognito JWKS.');
    }

    const body = (await res.json()) as JwksResponse;
    if (!Array.isArray(body.keys) || body.keys.length === 0) {
      throw new UnauthorizedError('Cognito JWKS contains no signing keys.');
    }

    const nextMap = new Map<string, JwkWithKid>();
    for (const key of body.keys) {
      if (typeof key.kid === 'string' && key.kid.length > 0) {
        nextMap.set(key.kid, key);
      }
    }

    this.cachedKeys = nextMap;
    this.cacheExpiresAt = now + this.jwksTtlMs;
  }

  private async getSigningKey(kid: string): Promise<JwkWithKid> {
    await this.fetchJwks(false);
    let key = this.cachedKeys.get(kid);
    if (!key) {
      // Key rotation fallback: refresh JWKS once and retry lookup
      await this.fetchJwks(true);
      key = this.cachedKeys.get(kid);
    }
    if (!key) {
      throw new UnauthorizedError('JWT signing key not found in JWKS.');
    }
    return key;
  }

  async verifyToken(token: string): Promise<VerifiedJwtClaims> {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
      throw new UnauthorizedError('Malformed JWT structure.');
    }

    const [headerSeg, payloadSeg, signatureSeg] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg, 'header');

    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      throw new UnauthorizedError('Unsupported JWT algorithm or missing key ID.');
    }

    const payload = decodeBase64UrlJson<{
      iss?: string;
      aud?: string | string[];
      client_id?: string;
      token_use?: string;
      exp?: number;
      sub?: string;
      'cognito:groups'?: unknown;
    }>(payloadSeg, 'payload');

    // Validate claims before cryptographic verification or after; checking expiry/issuer early avoids stale key lookups
    const nowSec = Math.floor(this.nowMs() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      throw new UnauthorizedError('JWT has expired.');
    }

    if (payload.iss !== this.issuer) {
      throw new UnauthorizedError('JWT issuer mismatch.');
    }

    if (payload.token_use !== 'id' && payload.token_use !== 'access') {
      throw new UnauthorizedError('Invalid Cognito token_use claim.');
    }

    if (payload.token_use === 'id') {
      const audMatch = Array.isArray(payload.aud)
        ? payload.aud.includes(this.clientId)
        : payload.aud === this.clientId;
      if (!audMatch) {
        throw new UnauthorizedError('JWT audience mismatch.');
      }
    } else if (payload.client_id !== this.clientId) {
      throw new UnauthorizedError('JWT client_id mismatch.');
    }

    if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
      throw new UnauthorizedError('JWT missing subject claim.');
    }

    const jwk = await this.getSigningKey(header.kid);
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerSeg}.${payloadSeg}`);
    verifier.end();

    const signatureValid = verifier.verify(publicKey, Buffer.from(signatureSeg, 'base64url'));
    if (!signatureValid) {
      throw new UnauthorizedError('Invalid JWT signature.');
    }

    const rawGroups = payload['cognito:groups'];
    const groups = Array.isArray(rawGroups)
      ? rawGroups.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
      : [];

    return {
      sub: payload.sub,
      tokenUse: payload.token_use,
      issuer: payload.iss,
      exp: payload.exp,
      groups,
    };
  }
}
