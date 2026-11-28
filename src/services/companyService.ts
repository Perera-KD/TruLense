import { getEnvConfig } from '../config/env';
import { DEMO_COMPANIES } from '../data/demoCompanies';
import {
  buildTruLenseEvidenceRecords,
  TRULENSE_COMPANY_ID,
} from '../../shared/data/trulenseSelfAudit.ts';
import type {
  ClaimCategory,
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

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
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
