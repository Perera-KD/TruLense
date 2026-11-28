import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEMO_COMPANIES } from '../../../shared/data/demoCompanies.ts';
import type { DemoCompany, EvidenceRecord } from '../../../shared/domain/types.ts';
import type { CompanyRepository, EvidenceRepository } from '../../domain/repositories.ts';

interface PersistedState {
  companies: DemoCompany[];
  evidence: EvidenceRecord[];
}

function seedEvidenceFromCompanies(companies: DemoCompany[]): EvidenceRecord[] {
  const records: EvidenceRecord[] = [];

  for (const company of companies) {
    for (const insight of company.insights) {
      records.push({
        id: insight.id,
        companyId: company.id,
        category: insight.linkedClaimCategory,
        evidenceType: 'customer_experience',
        polarity: insight.polarity,
        title: insight.theme,
        description: insight.quote,
        sourceUrl: null,
        sourcePlatform: insight.sourcePlatform,
        publishedOrSubmittedAt: insight.dateLabel,
        provenance: 'demo_seed',
        verificationStatus: 'demo_sample',
        piiRedacted: false,
      });
    }
  }

  return records;
}

function createInitialState(): PersistedState {
  const companies = structuredClone(DEMO_COMPANIES);
  return {
    companies,
    evidence: seedEvidenceFromCompanies(companies),
  };
}

/**
 * Lightweight local persistence adapter (in-memory with optional JSON file backing).
 * Designed to be replaced by a DynamoDB adapter in Phase 3+ without modifying domain/application logic.
 */
export class LocalJsonStore implements CompanyRepository, EvidenceRepository {
  private readonly filePath: string | null;
  private state: PersistedState;

  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    this.state = this.loadState();
  }

  private loadState(): PersistedState {
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const raw = readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (Array.isArray(parsed.companies) && Array.isArray(parsed.evidence)) {
          return parsed;
        }
      } catch {
        // Fall back to clean seed if local file is corrupted
      }
    }
    return createInitialState();
  }

  private persist(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  async list(searchQuery?: string): Promise<DemoCompany[]> {
    const trimmed = searchQuery?.trim().toLowerCase() ?? '';
    if (!trimmed) {
      return structuredClone(this.state.companies);
    }
    return structuredClone(
      this.state.companies.filter(
        (c) =>
          c.name.toLowerCase().includes(trimmed) ||
          c.industry.toLowerCase().includes(trimmed) ||
          c.tagline.toLowerCase().includes(trimmed),
      ),
    );
  }

  async findById(companyId: string): Promise<DemoCompany | null> {
    const found = this.state.companies.find(
      (c) => c.id === companyId || c.slug === companyId,
    );
    return found ? structuredClone(found) : null;
  }

  async incrementEvidenceSampleSize(companyId: string): Promise<void> {
    const company = this.state.companies.find((c) => c.id === companyId);
    if (company) {
      company.evidenceSampleSize += 1;
      this.persist();
    }
  }

  async listByCompanyId(companyId: string): Promise<EvidenceRecord[]> {
    return structuredClone(
      this.state.evidence.filter((item) => item.companyId === companyId),
    );
  }

  async findByContentHash(
    companyId: string,
    contentHash: string,
  ): Promise<EvidenceRecord | null> {
    const found = this.state.evidence.find(
      (item) => item.companyId === companyId && item.contentHash === contentHash,
    );
    return found ? structuredClone(found) : null;
  }

  async save(record: EvidenceRecord): Promise<EvidenceRecord> {
    this.state.evidence.unshift(structuredClone(record));
    this.persist();
    return structuredClone(record);
  }
}
