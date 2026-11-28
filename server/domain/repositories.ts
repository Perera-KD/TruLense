import type { DemoCompany, EvidenceRecord } from '../../shared/domain/types.ts';

export interface CompanyRepository {
  list(searchQuery?: string): Promise<DemoCompany[]>;
  findById(companyId: string): Promise<DemoCompany | null>;
  incrementEvidenceSampleSize(companyId: string): Promise<void>;
}

export interface EvidenceRepository {
  listByCompanyId(companyId: string): Promise<EvidenceRecord[]>;
  findByContentHash(companyId: string, contentHash: string): Promise<EvidenceRecord | null>;
  save(record: EvidenceRecord): Promise<EvidenceRecord>;
  /**
   * Optional atomic save + company sample-size increment (used by DynamoDBRepository
   * to prevent partial-write drift between evidence items and company counters).
   */
  saveAndIncrementSampleSize?(record: EvidenceRecord): Promise<EvidenceRecord>;
}
