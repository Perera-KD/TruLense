import { getEnvConfig } from '../config/env';
import { DEMO_COMPANIES } from '../data/demoCompanies';
import { ensureValidAccessToken } from './authService';
import type {
  ClaimCategory,
  DemoCompany,
  EvidenceRecord,
  EvidenceType,
  SentimentPolarity,
} from '../types/trulense';

export type DataSourceMode = 'api' | 'demo' | 'demo-fallback';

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
    const body = (await response.json()) as { data?: T; error?: { message?: string } };
    if (!response.ok) {
      throw new Error(body.error?.message ?? `API request failed (${response.status})`);
    }
    if (body.data === undefined) {
      throw new Error('Unexpected API response format.');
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
  } catch {
    return {
      companies: DEMO_COMPANIES,
      source: 'demo-fallback',
      notice: 'Local API is unreachable; running in graceful demo fallback mode.',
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
  try {
    return await fetchJsonWithTimeout<EvidenceRecord[]>(
      `${apiBaseUrl}/api/v1/companies/${encodeURIComponent(company.id)}/evidence`,
    );
  } catch {
    return mapDemoInsightsToEvidence(company);
  }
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
        verificationStatus: 'unverified',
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
