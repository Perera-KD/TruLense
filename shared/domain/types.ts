export type ClaimCategory = 'pricing' | 'support' | 'privacy' | 'reliability' | 'cancellation';

export type AlignmentStatus = 'fulfilled' | 'partial' | 'contradicted' | 'insufficient_evidence';

export type EvidenceStrength = 'low' | 'medium' | 'high';

export type SentimentPolarity = 'positive' | 'negative';

export type EvidenceType = 'customer_experience' | 'advertised_claim' | 'independent_report';

export type EvidenceProvenance = 'demo_seed' | 'user_submitted' | 'independent_source';

export type VerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'unverified'
  | 'pending_review'
  | 'demo_sample';

export type ModerationAction = 'approve' | 'reject';

export interface ModerationDecisionRecord {
  action: ModerationAction;
  moderatorSub: string;
  decidedAt: string;
  reason: string | null;
  previousStatus: VerificationStatus;
  newStatus: 'verified' | 'rejected';
}

export interface AdvertisedClaim {
  id: string;
  category: ClaimCategory;
  claimText: string;
  sourceLabel: string;
  alignment: AlignmentStatus;
  evidenceStrength: EvidenceStrength;
  summaryFinding: string;
  supportingCount: number;
  contradictingCount: number;
}

export interface CustomerInsight {
  id: string;
  polarity: SentimentPolarity;
  theme: string;
  quote: string;
  sourcePlatform: string;
  dateLabel: string;
  linkedClaimCategory: ClaimCategory;
  trustTier: 'demo_verified_sample' | 'demo_community_sample';
}

export interface EvidenceRecord {
  id: string;
  companyId: string;
  category: ClaimCategory;
  evidenceType: EvidenceType;
  polarity: SentimentPolarity | 'neutral';
  title: string;
  description: string;
  sourceUrl: string | null;
  sourcePlatform: string;
  publishedOrSubmittedAt: string;
  provenance: EvidenceProvenance;
  verificationStatus: VerificationStatus;
  piiRedacted: boolean;
  contentHash?: string;
  moderationDecision?: ModerationDecisionRecord;
  moderationHistory?: ModerationDecisionRecord[];
}

export interface DemoCompany {
  id: string;
  name: string;
  slug: string;
  industry: string;
  tagline: string;
  websiteDisplay: string;
  isDemoData: boolean;
  evidenceSampleSize: number;
  lastUpdatedLabel: string;
  claims: AdvertisedClaim[];
  insights: CustomerInsight[];
  aiSummaryNote: string;
}

export interface DeterministicScoreResult {
  gapScore: number;
  alignmentScore: number;
  gradeLabel: 'Low Gap' | 'Moderate Gap' | 'Notable Gap' | 'High Gap';
  confidenceLevel: 'Low' | 'Medium' | 'High';
  algorithmVersion: string;
  evaluatedClaimsCount: number;
  insufficientClaimsCount: number;
}

export interface CompanyScoreResponse {
  companyId: string;
  companyName: string;
  isDemoData: boolean;
  evidenceSampleSize: number;
  lastUpdatedLabel: string;
  score: DeterministicScoreResult;
  categoryBreakdown: Array<{
    claimId: string;
    category: ClaimCategory;
    alignment: AlignmentStatus;
    evidenceStrength: EvidenceStrength;
    supportingCount: number;
    contradictingCount: number;
  }>;
  disclaimer: string;
}
