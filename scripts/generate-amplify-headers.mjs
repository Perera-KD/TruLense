#!/usr/bin/env node
/**
 * Generates exact, non-wildcard Amplify Hosting security headers (customHttp.yml and/or
 * AWS CLI `--custom-headers` YAML payload) from deployed SAM outputs (`HttpApiUrl`,
 * `CognitoHostedUiDomain`, and AWS region).
 *
 * Usage:
 *   node scripts/generate-amplify-headers.mjs \
 *     --api-url https://abc123.execute-api.ap-southeast-1.amazonaws.com/v1 \
 *     --cognito-domain trulense-dev-123456789012.auth.ap-southeast-1.amazoncognito.com \
 *     --region ap-southeast-1 \
 *     --out-yaml customHttp.yml
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function validateOrigin(rawUrl, label) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https:// (received ${parsed.protocol}).`);
  }
  if (parsed.hostname.includes('*')) {
    throw new Error(`${label} must not contain wildcard hosts.`);
  }
  return parsed.origin;
}

function validateHostname(rawDomain, label) {
  const clean = String(rawDomain || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
  if (!clean || clean.includes('*') || !/^[a-z0-9.-]+$/i.test(clean)) {
    throw new Error(`${label} must be a valid non-wildcard hostname.`);
  }
  return `https://${clean}`;
}

export function buildCspPolicy({ apiUrl, cognitoDomain, region = 'ap-southeast-1' }) {
  const apiOrigin = validateOrigin(apiUrl, 'apiUrl');
  const cognitoHostedOrigin = validateHostname(cognitoDomain, 'cognitoDomain');
  const cleanRegion = String(region || 'ap-southeast-1').trim();
  if (!/^[a-z]{2}-[a-z-]+-\d+$/.test(cleanRegion)) {
    throw new Error(`Invalid AWS region: ${cleanRegion}`);
  }
  const cognitoIdpOrigin = `https://cognito-idp.${cleanRegion}.amazonaws.com`;

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    `connect-src 'self' ${apiOrigin} ${cognitoHostedOrigin} ${cognitoIdpOrigin}`,
    "frame-ancestors 'none'",
  ].join('; ');
}

export function buildCustomHttpYaml(options) {
  const csp = buildCspPolicy(options);
  return [
    'customHeaders:',
    "  - pattern: '**/*'",
    '    headers:',
    '      - key: Strict-Transport-Security',
    '        value: max-age=63072000; includeSubDomains',
    '      - key: X-Content-Type-Options',
    '        value: nosniff',
    '      - key: X-Frame-Options',
    '        value: DENY',
    '      - key: Referrer-Policy',
    '        value: no-referrer',
    '      - key: Permissions-Policy',
    '        value: camera=(), microphone=(), geolocation=()',
    '      - key: Content-Security-Policy',
    `        value: "${csp}"`,
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--') && i + 1 < argv.length) {
      args[token.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = parseArgs(process.argv.slice(2));
  const apiUrl = args['api-url'] ?? process.env.VITE_API_BASE_URL;
  const cognitoDomain = args['cognito-domain'] ?? process.env.VITE_COGNITO_DOMAIN;
  const region = args.region ?? process.env.AWS_REGION ?? 'ap-southeast-1';
  if (!apiUrl || !cognitoDomain) {
    console.error('Usage: node scripts/generate-amplify-headers.mjs --api-url <https://...> --cognito-domain <host> [--region ap-southeast-1] [--out-yaml customHttp.yml]');
    process.exit(1);
  }
  const yaml = buildCustomHttpYaml({ apiUrl, cognitoDomain, region });
  if (args['out-yaml']) {
    writeFileSync(args['out-yaml'], yaml, 'utf8');
    console.log(`Wrote ${args['out-yaml']}`);
  } else {
    process.stdout.write(yaml);
  }
}
