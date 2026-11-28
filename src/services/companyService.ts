import { getEnvConfig } from '../config/env';
import { DEMO_COMPANIES } from '../data/demoCompanies';
import {
  buildTruLenseEvidenceRecords,
  TRULENSE_COMPANY_ID,
} from '../../shared/data/trulenseSelfAudit.ts';
import type {
  ClaimCategory,
  ClaimExtractionResponse,
  CompanyAnalysisResponse,
  CompanyScoreResponse,
  DemoCompany,
  EvidenceRecord,
  EvidenceType,
  SentimentPolarity,
} from '../types/trulense';
import { ensureValidAccessToken } from './authService';

export type DataSourceMode = 'api' | 'demo' | 'demo-fallback';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface CompaniesLoadResult {
  companies: DemoCompany[];
  source: DataSourceMode;
  notice?: string;
}

export interface SubmitEvidencePayload {
  companyId: string;
  category: ClaimCategory;
  evidenceType: EvidenceType;
  polarity: SentimentPolarity | 'neutral';
  sourceUrl?: string;
  description: string;
}

export interface SubmitEvidenceResult {
  record: EvidenceRecord;
  persistedToApi: boolean;
}

function mapDemoInsightsToEvidence(company: DemoCompany): EvidenceRecord[] {
  if (company.id === TRULENSE_COMPANY_ID) {
    return buildTruLenseEvidenceRecords('after');
  }
  return company.insights.map((ins) => ({
    id: ins.id,
    companyId: company.id,
    category: ins.linkedClaimCategory,
    evidenceType: 'customer_experience',
    polarity: ins.polarity,
    title: ins.theme,
    description: ins.quote,
    sourceUrl: null,
    sourcePlatform: ins.sourcePlatform,
    publishedOrSubmittedAt: ins.dateLabel,
    provenance: 'demo_seed',
    verificationStatus: 'demo_sample',
    piiRedacted: false,
  }));
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 4000,
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    let body: { data?: T; error?: { code?: string; message?: string } } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      if (!response.ok) {
        throw new ApiError(response.status, `API request failed (${response.status})`);
      }
      throw new ApiError(response.status, 'Unexpected non-JSON API response.');
    }

    if (!response.ok) {
      throw new ApiError(
        response.status,
        body.error?.message ?? `API request failed (${response.status})`,
        body.error?.code,
      );
    }
    if (body.data === undefined) {
      throw new ApiError(response.status, 'Unexpected API response format.');
    }
    return body.data;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function listCompanies(): DemoCompany[] {
  return DEMO_COMPANIES;
}

export function getCompanyById(companies: DemoCompany[], companyId: string): DemoCompany {
  return companies.find((company) => company.id === companyId) ?? companies[0];
}

export async function fetchCompanies(): Promise<CompaniesLoadResult> {
  const { dataMode, apiBaseUrl } = getEnvConfig();
  if (dataMode !== 'api') {
    return { companies: DEMO_COMPANIES, source: 'demo' };
  }

  try {
    const companies = await fetchJsonWithTimeout<DemoCompany[]>(
      `${apiBaseUrl}/api/v1/companies`,
    );
    if (companies.length === 0) {
      return {
        companies: DEMO_COMPANIES,
        source: 'demo-fallback',
        notice: 'API returned no companies; showing demo dataset.',
      };
    }
    return { companies, source: 'api' };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Backend API unreachable.';
    return {
      companies: DEMO_COMPANIES,
      source: 'demo-fallback',
      notice: `API unavailable (${reason}); showing offline demo fallback dataset.`,
    };
  }
}

export async function fetchCompanyEvidence(
  company: DemoCompany,
  source: DataSourceMode,
): Promise<EvidenceRecord[]> {
  if (source !== 'api') {
    return mapDemoInsightsToEvidence(company);
  }

  const { apiBaseUrl } = getEnvConfig();
  return fetchJsonWithTimeout<EvidenceRecord[]>(
    `${apiBaseUrl}/api/v1/companies/${encodeURIComponent(company.id)}/evidence`,
  );
}

export async function fetchCompanyScore(
  companyId: string,
  source: DataSourceMode,
): Promise<CompanyScoreResponse | null> {
  if (source !== 'api') {
    return null;
  }

  const { apiBaseUrl } = getEnvConfig();
  return fetchJsonWithTimeout<CompanyScoreResponse>(
    `${apiBaseUrl}/api/v1/companies/${encodeURIComponent(companyId)}/score`,
  );
}

export async function fetchCompanyAnalysis(
  companyId: string,
  source: DataSourceMode,
): Promise<CompanyAnalysisResponse> {
  if (source !== 'api') {
    return {
      status: 'unavailable',
      companyId,
      companyName: '',
      evidenceCount: 0,
      analysis: null,
      reason: 'Live AI analysis endpoint is active only in API mode.',
    };
  }

  const { apiBaseUrl } = getEnvConfig();
  return fetchJsonWithTimeout<CompanyAnalysisResponse>(
    `${apiBaseUrl}/api/v1/companies/${encodeURIComponent(companyId)}/analysis`,
  );
}

export async function extractClaimsFromPageContent(
  company: DemoCompany,
  input: { pageContent: string; sourceLabel: string },
  source: DataSourceMode,
): Promise<ClaimExtractionResponse> {
  const trimmed = input.pageContent.trim();
  if (source !== 'api') {
    const sentences = trimmed
      .split(/(?<=[.!?])\s+|\r?\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 16)
      .slice(0, 5);

    const classify = (text: string): ClaimCategory => {
      const lower = text.toLowerCase();
      if (/price|fee|bill|cost|refund|charge|plan|\$/i.test(lower)) return 'pricing';
      if (/cancel|terminate|downgrade|lock-in|notice|contract/i.test(lower)) return 'cancellation';
      if (/privacy|data|encrypt|gdpr|pii|share|sell/i.test(lower)) return 'privacy';
      if (/support|chat|ticket|24\/7|response|sla/i.test(lower)) return 'support';
      return 'reliability';
    };

    return {
      status: 'available',
      companyId: company.id,
      companyName: company.name,
      extraction: {
        provider: 'mock-local',
        modelId: 'mock-phase2-v1',
        promptVersion: 'v1.0.0-mock-extract',
        companyId: company.id,
        sourceLabel: input.sourceLabel,
        aiGenerated: true,
        requiresHumanVerification: true,
        extractedClaims: sentences.map((s) => ({
          category: classify(s),
          claimText: s.slice(0, 280),
          sourceSection: input.sourceLabel,
          confidenceNote: 'Demo / mock extraction; requires verified evidence.',
        })),
        uncertaintyNotes: [
          'Demo mode uses local mock claim extraction; live Amazon Bedrock is not called.',
        ],
        injectionFlagged: false,
        inputHash: 'demo-local-preview',
        cached: false,
        inputTruncated: trimmed.length > 10_000,
      },
    };
  }

  const { apiBaseUrl } = getEnvConfig();
  const token = await ensureValidAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetchJsonWithTimeout<ClaimExtractionResponse>(
    `${apiBaseUrl}/api/v1/companies/${encodeURIComponent(company.id)}/extract-claims`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        pageContent: trimmed,
        sourceLabel: input.sourceLabel,
      }),
    },
    15000,
  );
}

export async function submitEvidenceToBackend(
  payload: SubmitEvidencePayload,
  source: DataSourceMode,
): Promise<SubmitEvidenceResult> {
  if (source !== 'api') {
    return {
      persistedToApi: false,
      record: {
        id: `local-preview-${Date.now()}`,
        companyId: payload.companyId,
        category: payload.category,
        evidenceType: payload.evidenceType,
        polarity: payload.polarity,
        title: payload.description.trim().slice(0, 72),
        description: payload.description.trim(),
        sourceUrl: payload.sourceUrl?.trim() || null,
        sourcePlatform: 'Local Validation Preview',
        publishedOrSubmittedAt: new Date().toISOString(),
        provenance: 'user_submitted',
        verificationStatus: 'pending',
        piiRedacted: false,
      },
    };
  }

  const { apiBaseUrl } = getEnvConfig();
  const token = await ensureValidAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const record = await fetchJsonWithTimeout<EvidenceRecord>(`${apiBaseUrl}/api/v1/evidence`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  return { record, persistedToApi: true };
}

export async function fetchPendingModerationQueue(
  source: DataSourceMode,
): Promise<EvidenceRecord[]> {
  if (source !== 'api') {
    return [];
  }

  const { apiBaseUrl } = getEnvConfig();
  const token = await ensureValidAccessToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return fetchJsonWithTimeout<EvidenceRecord[]>(`${apiBaseUrl}/api/v1/moderation/evidence`, {
    method: 'GET',
    headers,
  });
}

export async function submitModerationDecision(
  params: {
    companyId: string;
    evidenceId: string;
    action: 'approve' | 'reject';
    reason?: string;
  },
  source: DataSourceMode,
): Promise<EvidenceRecord> {
  if (source !== 'api') {
    throw new ApiError(403, 'Moderation queue requires live API mode and moderator auth.', 'FORBIDDEN');
  }

  const { apiBaseUrl } = getEnvConfig();
  const token = await ensureValidAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return fetchJsonWithTimeout<EvidenceRecord>(
    `${apiBaseUrl}/api/v1/moderation/evidence/${encodeURIComponent(params.companyId)}/${encodeURIComponent(params.evidenceId)}/decision`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: params.action,
        ...(params.reason ? { reason: params.reason } : {}),
      }),
    },
  );
}
