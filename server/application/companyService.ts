import {
  calculatePromiseGapScore,
  filterVerifiedEvidence,
} from '../../shared/domain/scoreCalculator.ts';
import { TRULENSE_COMPANY_ID } from '../../shared/data/trulenseSelfAudit.ts';
import type {
  CompanyScoreResponse,
  DemoCompany,
  EvidenceRecord,
} from '../../shared/domain/types.ts';
import {
  type AIAnalysisResult,
  type AIAnalyzer,
  type ClaimExtractionResult,
  validateAIAnalysisOutput,
} from '../domain/aiAnalyzer.ts';
import { AppError, NotFoundError, ValidationError } from '../domain/errors.ts';
import { redactPii, sanitizePlainText } from '../domain/piiRedactor.ts';
import type { CompanyRepository, EvidenceRepository } from '../domain/repositories.ts';

export interface CompanyAnalysisResponse {
  status: 'available' | 'empty' | 'unavailable';
  companyId: string;
  companyName: string;
  evidenceCount: number;
  analysis: AIAnalysisResult | null;
  reason?: string;
}

export interface ClaimExtractionResponse {
  status: 'available' | 'unavailable';
  companyId: string;
  companyName: string;
  extraction: ClaimExtractionResult | null;
  reason?: string;
}

export class CompanyService {
  private readonly companyRepo: CompanyRepository;
  private readonly evidenceRepo: EvidenceRepository;
  private readonly aiAnalyzer?: AIAnalyzer;

  constructor(
    companyRepo: CompanyRepository,
    evidenceRepo: EvidenceRepository,
    aiAnalyzer?: AIAnalyzer,
  ) {
    this.companyRepo = companyRepo;
    this.evidenceRepo = evidenceRepo;
    this.aiAnalyzer = aiAnalyzer;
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
    const records = await this.evidenceRepo.listByCompanyId(companyId);
    // Exclude rejected submissions from public reads and omit internal moderator audit metadata
    return records
      .filter((r) => r.verificationStatus !== 'rejected')
      .map((r) => {
        const { moderationDecision: _dec, moderationHistory: _hist, ...publicRecord } = r;
        void _dec;
        void _hist;
        return publicRecord;
      });
  }

  async getCompanyScore(companyId: string): Promise<CompanyScoreResponse> {
    const company = await this.getCompanyProfile(companyId);

    // For live non-demo companies (excluding TruLense's ledger-mapped self-audit),
    // derive sample size strictly from human-verified evidence records so demo_sample,
    // pending, and rejected items can never inflate score or confidence.
    let effectiveSampleSize = company.evidenceSampleSize;
    if (!company.isDemoData && company.id !== TRULENSE_COMPANY_ID) {
      const records = await this.evidenceRepo.listByCompanyId(company.id);
      effectiveSampleSize = filterVerifiedEvidence(records).length;
    }

    const score = calculatePromiseGapScore(company.claims, effectiveSampleSize);

    return {
      companyId: company.id,
      companyName: company.name,
      isDemoData: company.isDemoData,
      evidenceSampleSize: effectiveSampleSize,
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

  async getCompanyAnalysis(companyId: string): Promise<CompanyAnalysisResponse> {
    const company = await this.getCompanyProfile(companyId);
    const allEvidence = await this.evidenceRepo.listByCompanyId(company.id);
    // Exclude pending and rejected submissions so unverified/rejected reports never skew AI synthesis
    const evidence = allEvidence.filter(
      (r) => r.verificationStatus !== 'pending' && r.verificationStatus !== 'rejected',
    );

    if (!this.aiAnalyzer) {
      return {
        status: 'unavailable',
        companyId: company.id,
        companyName: company.name,
        evidenceCount: evidence.length,
        analysis: null,
        reason: 'AI analysis provider is not configured.',
      };
    }

    if (evidence.length === 0) {
      return {
        status: 'empty',
        companyId: company.id,
        companyName: company.name,
        evidenceCount: 0,
        analysis: null,
        reason: 'No evidence records are available to analyze for this company.',
      };
    }

    let rawResult: AIAnalysisResult;
    try {
      rawResult = await this.aiAnalyzer.analyzeCompany({
        companyId: company.id,
        companyName: company.name,
        claims: company.claims,
        evidence,
      });
    } catch {
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        'AI analysis is currently unavailable. Deterministic scores and evidence remain accessible.',
      );
    }

    const validClaimIds = new Set(company.claims.map((c) => c.id));
    const validEvidenceIds = new Set(evidence.map((e) => e.id));

    let validated: AIAnalysisResult;
    try {
      validated = validateAIAnalysisOutput(rawResult, validClaimIds, validEvidenceIds);
    } catch {
      throw new AppError(
        502,
        'AI_ANALYSIS_INVALID',
        'AI analysis output failed validation.',
      );
    }

    return {
      status: 'available',
      companyId: company.id,
      companyName: company.name,
      evidenceCount: evidence.length,
      analysis: {
        ...validated,
        inputHash: rawResult.inputHash,
        cached: rawResult.cached,
        inputTruncated: rawResult.inputTruncated,
      },
    };
  }

  async extractCompanyClaims(
    companyId: string,
    input: { pageContent: unknown; sourceLabel?: unknown },
  ): Promise<ClaimExtractionResponse> {
    const company = await this.getCompanyProfile(companyId);

    const rawContent =
      typeof input.pageContent === 'string' ? sanitizePlainText(input.pageContent) : '';
    if (rawContent.length < 40 || rawContent.length > 12_000) {
      throw new ValidationError('Invalid claim extraction payload.', {
        pageContent: 'pageContent must be between 40 and 12,000 characters.',
      });
    }

    const sourceLabel =
      typeof input.sourceLabel === 'string' && input.sourceLabel.trim().length > 0
        ? sanitizePlainText(input.sourceLabel).slice(0, 120)
        : 'Company-provided pricing/terms content';

    const redacted = redactPii(rawContent);

    if (!this.aiAnalyzer?.extractClaimsFromPage) {
      return {
        status: 'unavailable',
        companyId: company.id,
        companyName: company.name,
        extraction: null,
        reason: 'AI claim extraction provider is not configured.',
      };
    }

    try {
      const extraction = await this.aiAnalyzer.extractClaimsFromPage({
        companyId: company.id,
        companyName: company.name,
        sourceLabel,
        pageContent: redacted.text,
      });

      return {
        status: 'available',
        companyId: company.id,
        companyName: company.name,
        extraction,
      };
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'AI claim extraction is currently unavailable.';
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        `${message} Deterministic Promise Gap Scores remain unaffected.`,
      );
    }
  }
}
