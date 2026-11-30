import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_COMPANIES } from './data/demoCompanies';
import { clearAuthToken } from './services/authService';
import App from './App';

Element.prototype.scrollIntoView = vi.fn();

function makeValidJwt(expOffsetSeconds = 600): string {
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

describe('Trulense App in API + Cognito mode', () => {
  afterEach(() => {
    clearAuthToken();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('browses API companies, fetches deterministic score & live AI analysis, and renders truthful labels', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'api');
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.trulense.example');
    vi.stubEnv('VITE_COGNITO_DOMAIN', 'trulense-dev.auth.ap-southeast-1.amazoncognito.com');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client-123');

    const apiCompany = { ...DEMO_COMPANIES[0], isDemoData: false };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/companies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [apiCompany], count: 1 }),
        };
      }
      if (url.endsWith(`/api/v1/companies/${apiCompany.id}/evidence`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'ev-live-1',
                companyId: apiCompany.id,
                category: 'pricing',
                evidenceType: 'customer_experience',
                polarity: 'negative',
                title: 'Unexpected overage billing',
                description: 'Charged extra without prior notice.',
                sourceUrl: null,
                sourcePlatform: 'Community Submission',
                publishedOrSubmittedAt: '2026-11-28T00:00:00.000Z',
                provenance: 'user_submitted',
                verificationStatus: 'unverified',
                piiRedacted: false,
              },
            ],
            count: 1,
          }),
        };
      }
      if (url.endsWith(`/api/v1/companies/${apiCompany.id}/score`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              companyId: apiCompany.id,
              companyName: apiCompany.name,
              isDemoData: false,
              evidenceSampleSize: apiCompany.evidenceSampleSize,
              lastUpdatedLabel: apiCompany.lastUpdatedLabel,
              score: {
                gapScore: 42,
                alignmentScore: 58,
                gradeLabel: 'Moderate Gap',
                confidenceLevel: 'High',
                algorithmVersion: 'v1.0.0-demo',
                evaluatedClaimsCount: 5,
                insufficientClaimsCount: 0,
              },
              categoryBreakdown: [],
              disclaimer: 'Deterministic score.',
            },
          }),
        };
      }
      if (url.endsWith(`/api/v1/companies/${apiCompany.id}/analysis`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              status: 'available',
              companyId: apiCompany.id,
              companyName: apiCompany.name,
              evidenceCount: 1,
              analysis: {
                provider: 'mock-local',
                modelId: 'mock-phase2-v1',
                promptVersion: 'v1.0.0-mock',
                companyId: apiCompany.id,
                summaryNote: 'Live API synthesis summary.',
                positiveThemes: ['Fast onboarding'],
                negativeThemes: ['Unexpected overage billing'],
                uncertaintyNotes: ['Sample size is limited.'],
                claimAssessments: [
                  {
                    claimId: apiCompany.claims[0].id,
                    alignment: 'partial',
                    evidenceStrength: 'medium',
                    supportingEvidenceIds: [],
                    contradictingEvidenceIds: ['ev-live-1'],
                    rationale: 'Evidence indicates overage issues.',
                  },
                ],
                injectionFlagged: false,
              },
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByTestId('navbar-data-source')).toHaveTextContent('Live API');
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /CloudPulse Hosting/i }));

    expect(await screen.findByTestId('company-dataset-badge')).toHaveTextContent(
      'API-backed data',
    );
    expect(screen.getByTestId('promise-gap-verdict')).toHaveTextContent('Matches 58% of claims');
    expect(await screen.findByTestId('live-ai-analysis')).toBeInTheDocument();
    expect(screen.getByText('Live API synthesis summary.')).toBeInTheDocument();
    expect(screen.getByText('Fast onboarding')).toBeInTheDocument();
    expect(screen.getAllByText('Unexpected overage billing').length).toBeGreaterThan(0);
    expect(screen.getByText(/Summary of 4 audited claims/i)).toBeInTheDocument();
  });

  it('displays visible API unavailability notices without silently substituting demo evidence', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'api');
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.trulense.example');

    // Case 1: companies endpoint unreachable -> demo-fallback notice
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));
    render(<App />);
    expect(await screen.findByText(/API unavailable \(Network down\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('navbar-data-source')).toHaveTextContent('Demo fallback');

    // Case 2: companies succeeds, evidence & analysis fail -> visible error banner, no silent demo quotes
    vi.unstubAllGlobals();
    const fetchEvidenceFail = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/companies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [DEMO_COMPANIES[0]], count: 1 }),
        };
      }
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: { code: 'AI_UNAVAILABLE', message: 'Service unavailable' } }),
      };
    });
    vi.stubGlobal('fetch', fetchEvidenceFail);

    const user = userEvent.setup();
    render(<App />);
    const buttons = await screen.findAllByRole('button', { name: /CloudPulse Hosting/i });
    await user.click(buttons[buttons.length - 1]);

    expect(await screen.findByText(/Live evidence could not be loaded/i)).toBeInTheDocument();
    expect(await screen.findByText(/AI Analysis Unavailable/i)).toBeInTheDocument();
  });

  it('handles Cognito Bearer submission, 401/403/409 errors, independent_report validation, and modal form reset', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'api');
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.trulense.example');
    vi.stubEnv('VITE_COGNITO_DOMAIN', 'trulense-dev.auth.ap-southeast-1.amazoncognito.com');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client-123');

    const token = makeValidJwt(600);
    window.sessionStorage.setItem(
      'trulense.cognito.session',
      JSON.stringify({
        accessToken: token,
        expiresAt: Math.floor(Date.now() / 1000) + 600,
      }),
    );

    let postAttempt = 0;
    const postCalls: Array<{ authHeader: string | null; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/companies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [DEMO_COMPANIES[0]], count: 1 }),
        };
      }
      if (url.endsWith('/api/v1/evidence') && init?.method === 'POST') {
        postAttempt += 1;
        const headers = (init.headers ?? {}) as Record<string, string>;
        postCalls.push({
          authHeader: headers.Authorization ?? null,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
        });

        if (postAttempt === 1) {
          return {
            ok: false,
            status: 401,
            json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'Token missing' } }),
          };
        }
        if (postAttempt === 2) {
          return {
            ok: false,
            status: 403,
            json: async () => ({ error: { code: 'FORBIDDEN', message: 'Forbidden' } }),
          };
        }
        if (postAttempt === 3) {
          return {
            ok: false,
            status: 409,
            json: async () => ({
              error: { code: 'DUPLICATE_EVIDENCE', message: 'Duplicate evidence submission.' },
            }),
          };
        }
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: {
              id: 'ev-new-1',
              companyId: DEMO_COMPANIES[0].id,
              category: 'pricing',
              evidenceType: 'independent_report',
              polarity: 'negative',
              title: 'Independent audit report',
              description: 'Independent audit confirmed undisclosed fees.',
              sourceUrl: 'https://audit.example.com/report',
              sourcePlatform: 'Community Submission',
              publishedOrSubmittedAt: new Date().toISOString(),
              provenance: 'user_submitted',
              verificationStatus: 'unverified',
              piiRedacted: false,
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: url.endsWith('/analysis')
            ? { status: 'empty', companyId: DEMO_COMPANIES[0].id, companyName: 'CloudPulse', evidenceCount: 0, analysis: null }
            : [],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submit evidence' }));
    const dialog = screen.getByRole('dialog');

    // Independent report requires https:// URL
    await user.click(within(dialog).getByLabelText(/Independent Report/i));
    await user.type(
      within(dialog).getByRole('textbox', { name: /Independent report findings/i }),
      'Independent audit confirmed undisclosed fees.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(within(dialog).getByText(/required for claims and independent reports/i)).toBeInTheDocument();

    // Provide valid https:// URL and test 401, 403, 409, then 201
    await user.type(
      within(dialog).getByLabelText(/Source or proof URL/i),
      'https://audit.example.com/report',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(await within(dialog).findByText(/Authentication required\. Please sign in/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(await within(dialog).findByText(/Access denied/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(await within(dialog).findByText(/Duplicate evidence submission\./i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(
      await within(dialog).findByText(/Submitted for moderation review \(Pending\)/i),
    ).toBeInTheDocument();
    expect(postCalls[0].authHeader).toBe(`Bearer ${token}`);
    expect(postCalls[3].body.evidenceType).toBe('independent_report');

    // Close and reopen modal -> form & success state reset cleanly
    await user.click(within(dialog).getByRole('button', { name: /Close preview/i }));
    await user.click(screen.getByRole('button', { name: 'Submit evidence' }));
    const reopened = screen.getByRole('dialog');
    expect(within(reopened).getByLabelText(/Source or proof URL/i)).toHaveValue('');

    // Sign out clears authenticated state
    await user.click(within(reopened).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument();
  });

  it('updates navbar authentication state immediately after Cognito redirect and opens evidence detail from carousel', async () => {
    vi.stubEnv('VITE_DATA_MODE', 'api');
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.trulense.example');
    vi.stubEnv('VITE_COGNITO_DOMAIN', 'trulense-dev.auth.ap-southeast-1.amazoncognito.com');
    vi.stubEnv('VITE_COGNITO_CLIENT_ID', 'client-123');

    const token = makeValidJwt(600);
    window.sessionStorage.setItem(
      'trulense.cognito.pkce',
      JSON.stringify({
        state: 'state-123',
        codeVerifier: 'verifier-123',
        redirectUri: 'http://localhost:5173',
      }),
    );
    window.history.replaceState(null, '', '/?code=auth-code-123&state=state-123');

    const apiCompany = { ...DEMO_COMPANIES[0], isDemoData: false };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/oauth2/token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: token, expires_in: 3600 }),
        };
      }
      if (url.endsWith('/api/v1/companies')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [apiCompany], count: 1 }),
        };
      }
      if (url.endsWith(`/api/v1/companies/${apiCompany.id}/evidence`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'ev-1',
                companyId: apiCompany.id,
                category: 'pricing',
                evidenceType: 'customer_experience',
                polarity: 'negative',
                title: 'First live evidence item',
                description: 'Full description for first live evidence item.',
                sourceUrl: null,
                sourcePlatform: 'Community Submission',
                publishedOrSubmittedAt: '2026-11-30T00:00:00.000Z',
                provenance: 'user_submitted',
                verificationStatus: 'verified',
                piiRedacted: false,
              },
              {
                id: 'ev-2',
                companyId: apiCompany.id,
                category: 'support',
                evidenceType: 'independent_report',
                polarity: 'positive',
                title: 'Second live evidence item',
                description: 'Full description for second live evidence item.',
                sourceUrl: 'https://example.com/report',
                sourcePlatform: 'Independent Audit',
                publishedOrSubmittedAt: '2026-11-29T00:00:00.000Z',
                provenance: 'independent_source',
                verificationStatus: 'verified',
                piiRedacted: false,
              },
            ],
            count: 2,
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<App />);

    // Navbar updates to Signed in immediately after Cognito callback without manual reload
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeInTheDocument();

    // Open company profile and verify compact Promise vs Reality grid opens detail drawer
    await user.click(screen.getByRole('button', { name: new RegExp(apiCompany.name, 'i') }));
    const grid = await screen.findByTestId('promise-reality-grid');
    const inspectPricingBtn = within(grid).getAllByRole('button', {
      name: /Inspect raw evidence \(1\)/i,
    })[0];
    await user.click(inspectPricingBtn);
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Evidence & Source Clause')).toBeInTheDocument();
    expect(within(drawer).getByText(/Full description for second live evidence item/i)).toBeInTheDocument();
  });
});
