import { calculatePromiseGapScore } from '../../shared/domain/scoreCalculator.ts';
import type {
  CompanyScoreResponse,
  DemoCompany,
  EvidenceRecord,
} from '../../shared/domain/types.ts';
import {
  type AIAnalysisResult,
  type AIAnalyzer,
  validateAIAnalysisOutput,
} from '../domain/aiAnalyzer.ts';
import { AppError, NotFoundError } from '../domain/errors.ts';
import type { CompanyRepository, EvidenceRepository } from '../domain/repositories.ts';

export interface CompanyAnalysisResponse {
  status: 'available' | 'empty' | 'unavailable';
  companyId: string;
  companyName: string;
  evidenceCount: number;
  analysis: AIAnalysisResult | null;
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

  async getCompanyAnalysis(companyId: string): Promise<CompanyAnalysisResponse> {
    const company = await this.getCompanyProfile(companyId);
    const evidence = await this.evidenceRepo.listByCompanyId(company.id);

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
}
