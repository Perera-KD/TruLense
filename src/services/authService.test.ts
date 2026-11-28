import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCognitoAuthorizeUrl,
  clearAuthToken,
  computeS256CodeChallenge,
  ensureValidAccessToken,
  getAuthToken,
  handleCognitoCallback,
  isJwtExpired,
} from './authService';

function makeUnsignedJwt(expOffsetSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'user-123',
      token_use: 'access',
      exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
    }),
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

describe('authService (Cognito Authorization Code + PKCE)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_COGNITO_DOMAIN', 'trulense-dev.auth.ap-southeast-1.amazoncognito.com');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client-123');
    vi.stubEnv('VITE_COGNITO_REDIRECT_URI', 'https://app.trulense.example/');
  });

  afterEach(() => {
    clearAuthToken();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('detects expired vs valid JWT exp claims with clock-skew buffer', () => {
    expect(isJwtExpired(makeUnsignedJwt(-60))).toBe(true);
    expect(isJwtExpired(makeUnsignedJwt(10))).toBe(true);
    expect(isJwtExpired(makeUnsignedJwt(300))).toBe(false);
    expect(isJwtExpired('not-a-jwt')).toBe(true);
  });

  it('generates Authorization Code + PKCE S256 login URL and exchanges code with state verification', async () => {
    const authUrl = await buildCognitoAuthorizeUrl();
    expect(authUrl).toBeTruthy();
    const parsed = new URL(authUrl!);
    expect(parsed.origin).toBe('https://trulense-dev.auth.ap-southeast-1.amazoncognito.com');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    const state = parsed.searchParams.get('state')!;
    const challenge = parsed.searchParams.get('code_challenge')!;
    expect(state.length).toBeGreaterThanOrEqual(20);
    expect(challenge.length).toBeGreaterThanOrEqual(40);

    const accessToken = makeUnsignedJwt(600);
    const idToken = makeUnsignedJwt(600);
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: accessToken,
        id_token: idToken,
        refresh_token: 'refresh-xyz',
        expires_in: 600,
      }),
    });

    const session = await handleCognitoCallback(
      `?code=auth-code-123&state=${encodeURIComponent(state)}`,
      mockFetch as unknown as typeof fetch,
    );

    expect(session?.accessToken).toBe(accessToken);
    expect(getAuthToken()).toBe(accessToken);

    const [tokenUrl, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://trulense-dev.auth.ap-southeast-1.amazoncognito.com/oauth2/token');
    const bodyParams = new URLSearchParams(String(init.body));
    expect(bodyParams.get('grant_type')).toBe('authorization_code');
    expect(bodyParams.get('code')).toBe('auth-code-123');
    expect(bodyParams.get('client_secret')).toBeNull();
    const verifier = bodyParams.get('code_verifier')!;
    expect(await computeS256CodeChallenge(verifier)).toBe(challenge);
  });

  it('rejects state mismatch, missing code, missing pending PKCE, and OAuth error callbacks', async () => {
    await buildCognitoAuthorizeUrl();
    await expect(handleCognitoCallback('?code=abc&state=wrong-state')).rejects.toThrow(
      'OAuth state mismatch',
    );

    await buildCognitoAuthorizeUrl();
    await expect(handleCognitoCallback('?state=only-state')).rejects.toThrow(
      'missing authorization code or state',
    );

    await expect(handleCognitoCallback('?code=abc&state=no-pending')).rejects.toThrow(
      'missing pending PKCE session state',
    );

    await expect(
      handleCognitoCallback('?error=access_denied&error_description=User%20cancelled'),
    ).rejects.toThrow('User cancelled');
  });

  it('handles token exchange failure and refreshes expired access tokens securely', async () => {
    const authUrl = await buildCognitoAuthorizeUrl();
    const state = new URL(authUrl!).searchParams.get('state')!;
    const failFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: 'invalid_grant', error_description: 'Code expired' }),
    });

    await expect(
      handleCognitoCallback(`?code=bad&state=${encodeURIComponent(state)}`, failFetch as unknown as typeof fetch),
    ).rejects.toThrow('Code expired');
    expect(getAuthToken()).toBeNull();

    // Seed an expired access token + refresh_token in sessionStorage
    const expiredAccess = makeUnsignedJwt(-60);
    window.sessionStorage.setItem(
      'trulense.cognito.session',
      JSON.stringify({
        accessToken: expiredAccess,
        refreshToken: 'refresh-123',
        expiresAt: Math.floor(Date.now() / 1000) - 60,
      }),
    );

    const freshAccess = makeUnsignedJwt(600);
    const refreshFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: freshAccess,
        expires_in: 600,
      }),
    });

    const refreshed = await ensureValidAccessToken(refreshFetch as unknown as typeof fetch);
    expect(refreshed).toBe(freshAccess);
    expect(getAuthToken()).toBe(freshAccess);

    // If refresh fails, session is cleared
    window.sessionStorage.setItem(
      'trulense.cognito.session',
      JSON.stringify({
        accessToken: expiredAccess,
        refreshToken: 'refresh-revoked',
        expiresAt: Math.floor(Date.now() / 1000) - 60,
      }),
    );
    const failingRefreshFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: 'invalid_grant' }),
    });
    expect(await ensureValidAccessToken(failingRefreshFetch as unknown as typeof fetch)).toBeNull();
    expect(getAuthToken()).toBeNull();
  });
});
