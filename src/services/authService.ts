import { getEnvConfig } from '../config/env';

const TOKEN_STORAGE_KEY = 'trulense.cognito.session';
const PKCE_STATE_STORAGE_KEY = 'trulense.cognito.pkce';
const EXPIRY_SKEW_SECONDS = 30;
export const AUTH_STATE_CHANGE_EVENT = 'trulense:auth-changed';

function notifyAuthStateChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(AUTH_STATE_CHANGE_EVENT));
  } catch {
    // Ignore event dispatch failures in restricted environments
  }
}

export interface CognitoSession {
  accessToken: string;
  idToken?: string;
  refreshToken?: string;
  expiresAt: number; // epoch seconds
}

interface PendingPkceState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function computeS256CodeChallenge(codeVerifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toBase64Url(new Uint8Array(digest));
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function decodeJwtExp(token: string): number | null {
  const payload = decodeJwtPayload(token);
  return payload && typeof payload.exp === 'number' ? payload.exp : null;
}

/**
 * Reads `cognito:groups` from the active session JWT for UI visibility only.
 * Server-side Cognito JWT verification + group enforcement is always authoritative.
 */
export function getAuthGroups(): string[] {
  const session = readSession();
  if (!session) return [];
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (session.expiresAt <= nowSeconds + EXPIRY_SKEW_SECONDS || isJwtExpired(session.accessToken, nowSeconds)) {
    return [];
  }
  const payload = decodeJwtPayload(session.accessToken) ?? (session.idToken ? decodeJwtPayload(session.idToken) : null);
  const rawGroups = payload?.['cognito:groups'];
  if (!Array.isArray(rawGroups)) return [];
  return rawGroups.filter((g): g is string => typeof g === 'string' && g.trim().length > 0);
}

export function isModeratorSession(): boolean {
  return getAuthGroups().includes('moderators');
}

export function isJwtExpired(token: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const exp = decodeJwtExp(token);
  if (exp === null) return true;
  return exp <= nowSeconds + EXPIRY_SKEW_SECONDS;
}

export function isCognitoConfigured(): boolean {
  const { cognitoDomain, cognitoClientId } = getEnvConfig();
  return Boolean(cognitoDomain && cognitoClientId);
}

function resolveRedirectUri(): string {
  const { cognitoRedirectUri } = getEnvConfig();
  if (cognitoRedirectUri) return cognitoRedirectUri;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

function readSession(): CognitoSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CognitoSession>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return parsed as CognitoSession;
  } catch {
    return null;
  }
}

function writeSession(session: CognitoSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage failures in restricted browser contexts
  }
  notifyAuthStateChanged();
}

export function clearAuthToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(PKCE_STATE_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
  notifyAuthStateChanged();
}

export function hasPendingCognitoCallback(search?: string): boolean {
  if (typeof window === 'undefined' && search === undefined) return false;
  const rawSearch = search ?? window.location.search;
  if (!rawSearch || rawSearch.length < 2) return false;
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  return params.has('code') || params.has('error');
}

export function hasStoredSession(): boolean {
  return readSession() !== null;
}

export interface AuthSessionSummary {
  isModerator: boolean;
  expiresAt: number;
  label: string | null;
}

export function getAuthSessionSummary(): AuthSessionSummary | null {
  const session = readSession();
  if (!session) return null;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (session.expiresAt <= nowSeconds + EXPIRY_SKEW_SECONDS || isJwtExpired(session.accessToken, nowSeconds)) {
    return null;
  }
  const idPayload = session.idToken ? decodeJwtPayload(session.idToken) : null;
  const accessPayload = decodeJwtPayload(session.accessToken);
  const rawEmail = idPayload?.email ?? accessPayload?.email ?? accessPayload?.username;
  const label = typeof rawEmail === 'string' && rawEmail.trim().length > 0 ? rawEmail.trim() : null;
  return {
    isModerator: isModeratorSession(),
    expiresAt: session.expiresAt,
    label,
  };
}

export function getAuthToken(): string | null {
  const session = readSession();
  if (!session) return null;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (session.expiresAt <= nowSeconds + EXPIRY_SKEW_SECONDS || isJwtExpired(session.accessToken, nowSeconds)) {
    return null;
  }
  return session.accessToken;
}

/**
 * Initiates Cognito Hosted UI Authorization Code + PKCE (S256) flow.
 * Generates cryptographic state and code_verifier, persisting them in sessionStorage.
 */
export async function buildCognitoAuthorizeUrl(
  screenHint: 'login' | 'signup' = 'login',
): Promise<string | null> {
  const { cognitoDomain, cognitoClientId } = getEnvConfig();
  if (!cognitoDomain || !cognitoClientId || typeof window === 'undefined') {
    return null;
  }

  const state = generateRandomBase64Url(24);
  const codeVerifier = generateRandomBase64Url(32);
  const codeChallenge = await computeS256CodeChallenge(codeVerifier);
  const redirectUri = resolveRedirectUri();

  const pending: PendingPkceState = { state, codeVerifier, redirectUri };
  window.sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, JSON.stringify(pending));

  const params = new URLSearchParams({
    client_id: cognitoClientId,
    response_type: 'code',
    scope: 'openid email',
    redirect_uri: redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  return `https://${cognitoDomain}/${screenHint}?${params.toString()}`;
}

interface TokenEndpointResponse {
  access_token?: string;
  id_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

async function exchangeTokenEndpoint(
  bodyParams: URLSearchParams,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenEndpointResponse> {
  const { cognitoDomain } = getEnvConfig();
  const response = await fetchImpl(`https://${cognitoDomain}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: bodyParams.toString(),
  });

  const data = (await response.json()) as TokenEndpointResponse;
  if (!response.ok || !data.access_token) {
    throw new Error(
      data.error_description ?? data.error ?? `Cognito token exchange failed (${response.status}).`,
    );
  }
  return data;
}

/**
 * Handles the Cognito Authorization Code callback (?code=...&state=...).
 * Validates OAuth error params, verifies cryptographic state, and exchanges the code with PKCE.
 */
export async function handleCognitoCallback(
  search?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CognitoSession | null> {
  if (typeof window === 'undefined') return null;
  const rawSearch = search ?? window.location.search;
  if (!rawSearch || rawSearch.length < 2) return null;

  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  const oauthError = params.get('error');
  if (oauthError) {
    window.sessionStorage.removeItem(PKCE_STATE_STORAGE_KEY);
    const desc = params.get('error_description');
    throw new Error(desc ? `Cognito sign-in failed: ${desc}` : `Cognito sign-in failed: ${oauthError}`);
  }

  const code = params.get('code');
  const returnedState = params.get('state');
  if (!code && !returnedState) {
    return null;
  }

  const rawPending = window.sessionStorage.getItem(PKCE_STATE_STORAGE_KEY);
  window.sessionStorage.removeItem(PKCE_STATE_STORAGE_KEY);

  if (!code || !returnedState) {
    throw new Error('Invalid Cognito callback: missing authorization code or state.');
  }
  if (!rawPending) {
    throw new Error('Invalid Cognito callback: missing pending PKCE session state.');
  }

  let pending: PendingPkceState;
  try {
    pending = JSON.parse(rawPending) as PendingPkceState;
  } catch {
    throw new Error('Invalid Cognito callback: corrupted PKCE session state.');
  }

  if (pending.state !== returnedState) {
    throw new Error('Invalid Cognito callback: OAuth state mismatch.');
  }

  const { cognitoClientId } = getEnvConfig();
  if (!cognitoClientId) {
    throw new Error('Cognito client ID is not configured.');
  }

  const tokenData = await exchangeTokenEndpoint(
    new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cognitoClientId,
      code,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.codeVerifier,
    }),
    fetchImpl,
  );

  const expiresIn = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
  const session: CognitoSession = {
    accessToken: tokenData.access_token!,
    idToken: tokenData.id_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + expiresIn,
  };
  writeSession(session);
  return session;
}

/**
 * Returns a valid Cognito access token, refreshing with refresh_token if expired.
 * Clears session and returns null if refresh fails or no session exists.
 */
export async function ensureValidAccessToken(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const valid = getAuthToken();
  if (valid) return valid;

  const session = readSession();
  if (!session?.refreshToken) {
    clearAuthToken();
    return null;
  }

  const { cognitoDomain, cognitoClientId } = getEnvConfig();
  if (!cognitoDomain || !cognitoClientId) {
    clearAuthToken();
    return null;
  }

  try {
    const tokenData = await exchangeTokenEndpoint(
      new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: cognitoClientId,
        refresh_token: session.refreshToken,
      }),
      fetchImpl,
    );
    const expiresIn = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
    const updated: CognitoSession = {
      accessToken: tokenData.access_token!,
      idToken: tokenData.id_token ?? session.idToken,
      refreshToken: tokenData.refresh_token ?? session.refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + expiresIn,
    };
    writeSession(updated);
    return updated.accessToken;
  } catch {
    clearAuthToken();
    return null;
  }
}
