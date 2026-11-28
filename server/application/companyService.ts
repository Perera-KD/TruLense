import { calculatePromiseGapScore } from '../../shared/domain/scoreCalculator.ts';
import type {
  CompanyScoreResponse,
  DemoCompany,
  EvidenceRecord,
} from '../../shared/domain/types.ts';
import { NotFoundError } from '../domain/errors.ts';
import type { CompanyRepository, EvidenceRepository } from '../domain/repositories.ts';

export class CompanyService {
  private readonly companyRepo: CompanyRepository;
  private readonly evidenceRepo: EvidenceRepository;

  constructor(companyRepo: CompanyRepository, evidenceRepo: EvidenceRepository) {
    this.companyRepo = companyRepo;
    this.evidenceRepo = evidenceRepo;
  }

  async listCompanies(searchQuery?: string): Promise<DemoCompany[]> {
    return this.companyRepo.list(searchQuery);
  }

  async getCompanyProfile(companyId: string): Promise<DemoCompany> {
    const company = await this.companyRepo.findById(companyId);
    if (!company) {
      throw new NotFoundError(`Company "${companyId}" was not found.`);
    }
    return company;
  }

  async getCompanyEvidence(companyId: string): Promise<EvidenceRecord[]> {
    await this.getCompanyProfile(companyId);
    return this.evidenceRepo.listByCompanyId(companyId);
  }

  async getCompanyScore(companyId: string): Promise<CompanyScoreResponse> {
    const company = await this.getCompanyProfile(companyId);
    const score = calculatePromiseGapScore(company.claims, company.evidenceSampleSize);

    return {
      companyId: company.id,
      companyName: company.name,
      isDemoData: company.isDemoData,
      evidenceSampleSize: company.evidenceSampleSize,
      lastUpdatedLabel: company.lastUpdatedLabel,
      score,
      categoryBreakdown: company.claims.map((claim) => ({
        claimId: claim.id,
        category: claim.category,
        alignment: claim.alignment,
        evidenceStrength: claim.evidenceStrength,
        supportingCount: claim.supportingCount,
        contradictingCount: claim.contradictingCount,
      })),
      disclaimer:
        'The Promise Gap Score is a deterministic project indicator derived from structured claim-evidence counts, not a legal or financial judgment.',
    };
  }
}
