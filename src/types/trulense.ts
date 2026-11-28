export * from '../../shared/domain/types.ts';

export interface ClaimAssessment {
  claimId: string;
  alignment: import('../../shared/domain/types.ts').AlignmentStatus;
  evidenceStrength: import('../../shared/domain/types.ts').EvidenceStrength;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  rationale: string;
}

export interface AIAnalysisResult {
  provider: string;
  modelId: string;
  promptVersion: string;
  companyId: string;
  summaryNote: string;
  positiveThemes: string[];
  negativeThemes: string[];
  uncertaintyNotes: string[];
  claimAssessments: ClaimAssessment[];
  injectionFlagged: boolean;
  inputHash?: string;
  cached?: boolean;
  inputTruncated?: boolean;
}

export interface CompanyAnalysisResponse {
  status: 'available' | 'empty' | 'unavailable';
  companyId: string;
  companyName: string;
  evidenceCount: number;
  analysis: AIAnalysisResult | null;
  reason?: string;
}
