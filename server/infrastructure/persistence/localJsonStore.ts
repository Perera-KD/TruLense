import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEMO_COMPANIES } from '../../../shared/data/demoCompanies.ts';
import type {
  DemoCompany,
  EvidenceRecord,
  VerificationStatus,
} from '../../../shared/domain/types.ts';
import { ConflictError, NotFoundError } from '../../domain/errors.ts';
import type {
  CompanyRepository,
  EvidenceRepository,
  ModerationDecisionParams,
} from '../../domain/repositories.ts';

interface PersistedState {
  companies: DemoCompany[];
  evidence: EvidenceRecord[];
}

export class LocalStorePersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalStorePersistenceError';
  }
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
 * Lightweight local persistence adapter (in-memory with optional atomic JSON file backing).
 * Preserved for local development; DynamoDBRepository is used in AWS Lambda.
 */
export class LocalJsonStore implements CompanyRepository, EvidenceRepository {
  private readonly filePath: string | null;
  private state: PersistedState;

  constructor(filePath: string | null = null) {
    this.filePath = filePath;
    this.state = this.loadState();
  }

  private loadState(): PersistedState {
    if (!this.filePath || !existsSync(this.filePath)) {
      return createInitialState();
    }

    let raw: string;
    try {
      raw = readFileSync(this.filePath, 'utf8');
    } catch (error) {
      throw new LocalStorePersistenceError(
        `Failed to read local store file "${this.filePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new LocalStorePersistenceError(
        `Local store file "${this.filePath}" contains malformed JSON. Refusing to overwrite existing data.`,
      );
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray((parsed as PersistedState).companies) ||
      !Array.isArray((parsed as PersistedState).evidence)
    ) {
      throw new LocalStorePersistenceError(
        `Local store file "${this.filePath}" has invalid schema (expected companies and evidence arrays).`,
      );
    }

    return parsed as PersistedState;
  }

  private persist(): void {
    if (!this.filePath) return;

    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });

    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const serialized = JSON.stringify(this.state, null, 2);

    try {
      writeFileSync(tmpPath, serialized, 'utf8');
      renameSync(tmpPath, this.filePath);
    } catch (error) {
      if (existsSync(tmpPath)) {
        try {
          unlinkSync(tmpPath);
        } catch {
          // Best-effort cleanup of temp file
        }
      }
      throw new LocalStorePersistenceError(
        `Failed to persist local store file "${this.filePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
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

  async listByVerificationStatus(status: VerificationStatus): Promise<EvidenceRecord[]> {
    return structuredClone(
      this.state.evidence.filter((item) => item.verificationStatus === status),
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
    if (record.contentHash) {
      const duplicate = this.state.evidence.find(
        (item) =>
          item.companyId === record.companyId && item.contentHash === record.contentHash,
      );
      if (duplicate) {
        throw new ConflictError(
          'Duplicate evidence submission: an identical record already exists for this company and category.',
        );
      }
    }

    this.state.evidence.unshift(structuredClone(record));
    this.persist();
    return structuredClone(record);
  }

  async applyModerationDecision(params: ModerationDecisionParams): Promise<EvidenceRecord> {
    const target = this.state.evidence.find(
      (item) => item.companyId === params.companyId && item.id === params.evidenceId,
    );
    if (!target) {
      throw new NotFoundError(
        `Evidence "${params.evidenceId}" for company "${params.companyId}" was not found.`,
      );
    }

    if (target.verificationStatus !== 'pending') {
      throw new ConflictError(
        `Evidence "${params.evidenceId}" has already been moderated (current status: ${target.verificationStatus}).`,
        'MODERATION_CONFLICT',
      );
    }

    const company = this.state.companies.find((c) => c.id === params.companyId);
    if (!company) {
      throw new NotFoundError(`Company "${params.companyId}" was not found.`);
    }

    const history = Array.isArray(target.moderationHistory) ? [...target.moderationHistory] : [];
    history.push(structuredClone(params.decision));

    target.verificationStatus = params.decision.newStatus;
    target.moderationDecision = structuredClone(params.decision);
    target.moderationHistory = history;

    if (params.incrementSampleSize) {
      company.evidenceSampleSize += 1;
    }

    this.persist();
    return structuredClone(target);
  }
}
