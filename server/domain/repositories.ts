import type {
  DemoCompany,
  EvidenceRecord,
  ModerationDecisionRecord,
  VerificationStatus,
} from '../../shared/domain/types.ts';

export interface CompanyRepository {
  list(searchQuery?: string): Promise<DemoCompany[]>;
  findById(companyId: string): Promise<DemoCompany | null>;
  incrementEvidenceSampleSize(companyId: string): Promise<void>;
}

export interface ModerationDecisionParams {
  companyId: string;
  evidenceId: string;
  decision: ModerationDecisionRecord;
  incrementSampleSize: boolean;
}

export interface EvidenceRepository {
  listByCompanyId(companyId: string): Promise<EvidenceRecord[]>;
  listByVerificationStatus(status: VerificationStatus): Promise<EvidenceRecord[]>;
  findByContentHash(companyId: string, contentHash: string): Promise<EvidenceRecord | null>;
  save(record: EvidenceRecord): Promise<EvidenceRecord>;
  applyModerationDecision(params: ModerationDecisionParams): Promise<EvidenceRecord>;
  /**
   * Optional atomic save + company sample-size increment (used by DynamoDBRepository
   * to prevent partial-write drift between evidence items and company counters).
   */
  saveAndIncrementSampleSize?(record: EvidenceRecord): Promise<EvidenceRecord>;
}
