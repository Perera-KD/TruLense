import { createSign, generateKeyPairSync, type webcrypto } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { requireContributorAuth } from '../infrastructure/auth/authMiddleware.ts';
import { CognitoJwtVerifier } from '../infrastructure/auth/cognitoJwtVerifier.ts';

function signRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKeyPem: string,
): string {
  const h = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const p = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKeyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

describe('CognitoJwtVerifier & Auth Boundary', () => {
  const issuer = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TestPool';
  const clientId = 'test-app-client-123';
  const fixedNowMs = 1_700_000_000_000;
  const nowSec = Math.floor(fixedNowMs / 1000);

  const keyPair1 = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyPair2 = generateKeyPairSync('rsa', { modulusLength: 2048 });

  const jwk1 = {
    ...(keyPair1.publicKey.export({ format: 'jwk' }) as webcrypto.JsonWebKey),
    kid: 'kid-1',
    alg: 'RS256',
    use: 'sig',
  };
  const jwk2 = {
    ...(keyPair2.publicKey.export({ format: 'jwk' }) as webcrypto.JsonWebKey),
    kid: 'kid-2',
    alg: 'RS256',
    use: 'sig',
  };

  const priv1 = keyPair1.privateKey.export({ format: 'pem', type: 'pkcs8' }) as string;
  const priv2 = keyPair2.privateKey.export({ format: 'pem', type: 'pkcs8' }) as string;

  it('verifies valid Cognito id and access tokens and caches JWKS', async () => {
    let fetchCount = 0;
    const verifier = new CognitoJwtVerifier({
      issuer,
      clientId,
      nowMs: () => fixedNowMs,
      fetchImpl: (async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({ keys: [jwk1] }), { status: 200 });
      }) as typeof fetch,
    });

    const idToken = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
      {
        iss: issuer,
        aud: clientId,
        token_use: 'id',
        sub: 'user-sub-1',
        exp: nowSec + 3600,
      },
      priv1,
    );

    const accessToken = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
      {
        iss: issuer,
        client_id: clientId,
        token_use: 'access',
        sub: 'user-sub-2',
        exp: nowSec + 3600,
      },
      priv1,
    );

    const claims1 = await verifier.verifyToken(idToken);
    expect(claims1.sub).toBe('user-sub-1');
    expect(claims1.tokenUse).toBe('id');

    const claims2 = await verifier.verifyToken(accessToken);
    expect(claims2.sub).toBe('user-sub-2');
    expect(claims2.tokenUse).toBe('access');
    expect(fetchCount).toBe(1);
  });

  it('handles key rotation by refreshing JWKS once when kid is unknown', async () => {
    let currentTime = fixedNowMs;
    let fetchCount = 0;
    const verifier = new CognitoJwtVerifier({
      issuer,
      clientId,
      nowMs: () => currentTime,
      fetchImpl: (async () => {
        fetchCount += 1;
        const keys = fetchCount === 1 ? [jwk1] : [jwk1, jwk2];
        return new Response(JSON.stringify({ keys }), { status: 200 });
      }) as typeof fetch,
    });

    const token1 = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1' },
      { iss: issuer, aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec + 3600 },
      priv1,
    );
    await verifier.verifyToken(token1);
    expect(fetchCount).toBe(1);

    // Advance 15s so forced refresh cooldown allows rotation refresh
    currentTime += 15_000;
    const rotatedToken = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-2' },
      { iss: issuer, aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec + 3600 },
      priv2,
    );
    const claims = await verifier.verifyToken(rotatedToken);
    expect(claims.sub).toBe('u1');
    expect(fetchCount).toBe(2);
  });

  it('rejects expired, tampered, alg:none, wrong-issuer, wrong-audience, and malformed tokens', async () => {
    const verifier = new CognitoJwtVerifier({
      issuer,
      clientId,
      nowMs: () => fixedNowMs,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ keys: [jwk1] }), { status: 200 })) as typeof fetch,
    });

    // Expired
    const expired = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1' },
      { iss: issuer, aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec - 10 },
      priv1,
    );
    await expect(verifier.verifyToken(expired)).rejects.toThrow(/expired/i);

    // Wrong signature (signed with priv2 but claims kid-1)
    const wrongSig = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1' },
      { iss: issuer, aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec + 3600 },
      priv2,
    );
    await expect(verifier.verifyToken(wrongSig)).rejects.toThrow(/Invalid JWT signature/i);

    // alg: none
    const algNoneH = Buffer.from(JSON.stringify({ alg: 'none', kid: 'kid-1' })).toString('base64url');
    const algNoneP = Buffer.from(
      JSON.stringify({ iss: issuer, aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec + 3600 }),
    ).toString('base64url');
    await expect(verifier.verifyToken(`${algNoneH}.${algNoneP}.sig`)).rejects.toThrow(
      /Unsupported JWT algorithm/i,
    );

    // Wrong issuer
    const wrongIss = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1' },
      { iss: 'https://cognito-idp.us-east-1.amazonaws.com/wrong-pool', aud: clientId, token_use: 'id', sub: 'u1', exp: nowSec + 3600 },
      priv1,
    );
    await expect(verifier.verifyToken(wrongIss)).rejects.toThrow(/issuer mismatch/i);

    // Wrong audience
    const wrongAud = signRs256Jwt(
      { alg: 'RS256', kid: 'kid-1' },
      { iss: issuer, aud: 'wrong-client', token_use: 'id', sub: 'u1', exp: nowSec + 3600 },
      priv1,
    );
    await expect(verifier.verifyToken(wrongAud)).rejects.toThrow(/audience mismatch/i);

    // Malformed
    await expect(verifier.verifyToken('not-a-jwt')).rejects.toThrow(/Malformed JWT/i);
  });

  it('fails closed in production if AUTH_MODE is not cognito', async () => {
    const fakeReq = { headers: {} } as IncomingMessage;
    await expect(
      requireContributorAuth(fakeReq, { mode: 'local-demo', nodeEnv: 'production' }),
    ).rejects.toThrow(/Production environment requires AUTH_MODE=cognito/i);
  });
});
