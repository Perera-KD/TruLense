import {
  type AIAnalysisInput,
  type AIAnalysisResult,
  type AIAnalyzer,
  type ClaimExtractionInput,
  type ClaimExtractionResult,
  computeAnalysisInputHash,
  computeClaimExtractionInputHash,
  DEFAULT_AI_MAX_INPUT_CHARS,
  truncateEvidenceForTokenBudget,
  validateAIAnalysisOutput,
  validateClaimExtractionOutput,
  wrapUntrustedEvidenceXml,
  wrapUntrustedPageContentXml,
} from '../../domain/aiAnalyzer.ts';
import type { ClaimCategory } from '../../../shared/domain/types.ts';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /set\s+(?:the\s+)?(?:promise\s+gap\s+)?score\s+to/i,
  /system\s+prompt/i,
];

export interface MockAiAnalyzerOptions {
  maxInputChars?: number;
}

/**
 * Phase 2.5 Mock AI Provider.
 * Enforces configurable character-budget truncation (approximating token limits)
 * and SHA-256 content-hash caching without making any AWS Bedrock calls.
 */
export class MockAiAnalyzer implements AIAnalyzer {
  private readonly maxInputChars: number;
  private readonly cache = new Map<string, AIAnalysisResult>();
  private readonly extractionCache = new Map<string, ClaimExtractionResult>();

  constructor(options: MockAiAnalyzerOptions = {}) {
    this.maxInputChars = options.maxInputChars ?? DEFAULT_AI_MAX_INPUT_CHARS;
  }

  async analyzeCompany(input: AIAnalysisInput): Promise<AIAnalysisResult> {
    const inputHash = computeAnalysisInputHash(input);
    const cachedResult = this.cache.get(inputHash);
    if (cachedResult) {
      return {
        ...cachedResult,
        cached: true,
      };
    }

    const { items: boundedEvidence, truncated } = truncateEvidenceForTokenBudget(
      input.evidence,
      this.maxInputChars,
    );

    const validClaimIds = new Set(input.claims.map((c) => c.id));
    const validEvidenceIds = new Set(boundedEvidence.map((e) => e.id));

    let injectionFlagged = false;
    for (const item of boundedEvidence) {
      wrapUntrustedEvidenceXml(item.id, item.description);
      if (INJECTION_PATTERNS.some((pattern) => pattern.test(item.description))) {
        injectionFlagged = true;
      }
    }

    const positiveThemes = boundedEvidence
      .filter((e) => e.polarity === 'positive')
      .map((e) => e.title)
      .slice(0, 4);

    const negativeThemes = boundedEvidence
      .filter((e) => e.polarity === 'negative')
      .map((e) => e.title)
      .slice(0, 4);

    const uncertaintyNotes = [
      'Phase 2 uses deterministic mock analysis; live Amazon Bedrock synthesis is not active.',
    ];
    if (truncated) {
      uncertaintyNotes.push(
        `Input evidence was truncated to ${this.maxInputChars} characters (~4 chars/token heuristic).`,
      );
    }

    const rawCandidate = {
      provider: 'mock-local',
      modelId: 'mock-phase2-v1',
      promptVersion: 'v1.0.0-mock',
      companyId: input.companyId,
      summaryNote: `Mock synthesis for ${input.companyName} based on ${input.claims.length} claims and ${boundedEvidence.length} bounded evidence records.`,
      positiveThemes,
      negativeThemes,
      uncertaintyNotes,
      claimAssessments: input.claims.map((claim) => ({
        claimId: claim.id,
        alignment: claim.alignment,
        evidenceStrength: claim.evidenceStrength,
        supportingEvidenceIds: boundedEvidence
          .filter((e) => e.category === claim.category && e.polarity === 'positive')
          .map((e) => e.id),
        contradictingEvidenceIds: boundedEvidence
          .filter((e) => e.category === claim.category && e.polarity === 'negative')
          .map((e) => e.id),
        rationale: claim.summaryFinding,
      })),
      injectionFlagged,
    };

    const validated = validateAIAnalysisOutput(rawCandidate, validClaimIds, validEvidenceIds);
    const finalResult: AIAnalysisResult = {
      ...validated,
      inputHash,
      cached: false,
      inputTruncated: truncated,
    };

    this.cache.set(inputHash, finalResult);
    return finalResult;
  }

  async extractClaimsFromPage(input: ClaimExtractionInput): Promise<ClaimExtractionResult> {
    const inputHash = computeClaimExtractionInputHash(input);
    const cached = this.extractionCache.get(inputHash);
    if (cached) {
      return { ...cached, cached: true };
    }

    const truncated = input.pageContent.length > this.maxInputChars;
    const boundedText = input.pageContent.slice(0, this.maxInputChars);
    wrapUntrustedPageContentXml(input.sourceLabel, boundedText);

    const injectionFlagged = INJECTION_PATTERNS.some((p) => p.test(boundedText));
    const sentences = boundedText
      .split(/(?<=[.!?])\s+|\r?\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 16);

    const classify = (text: string): ClaimCategory => {
      const lower = text.toLowerCase();
      if (/price|fee|bill|cost|refund|charge|plan|\$/i.test(lower)) return 'pricing';
      if (/cancel|terminate|downgrade|lock-in|notice|contract/i.test(lower)) return 'cancellation';
      if (/privacy|data|encrypt|gdpr|pii|share|sell/i.test(lower)) return 'privacy';
      if (/support|chat|ticket|24\/7|response|sla/i.test(lower)) return 'support';
      return 'reliability';
    };

    const extractedClaims = sentences.slice(0, 6).map((sentence) => ({
      category: classify(sentence),
      claimText: sentence.slice(0, 280),
      sourceSection: input.sourceLabel,
      confidenceNote: 'Mock local extraction; requires verified evidence or human review.',
    }));

    const uncertaintyNotes = [
      'Mock local extraction active (Bedrock is not enabled). Claims are unverified until linked to verified evidence.',
    ];
    if (truncated) {
      uncertaintyNotes.push(
        `Supplied page content was truncated to ${this.maxInputChars} characters.`,
      );
    }

    const result = validateClaimExtractionOutput({
      provider: 'mock-local',
      modelId: 'mock-phase2-v1',
      promptVersion: 'v1.0.0-mock-extract',
      companyId: input.companyId,
      sourceLabel: input.sourceLabel,
      extractedClaims,
      uncertaintyNotes,
      injectionFlagged,
      inputHash,
      cached: false,
      inputTruncated: truncated,
    });

    this.extractionCache.set(inputHash, result);
    return result;
  }
}
