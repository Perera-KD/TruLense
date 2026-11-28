import {
  type AIAnalysisInput,
  type AIAnalysisResult,
  type AIAnalyzer,
  computeAnalysisInputHash,
  DEFAULT_AI_MAX_INPUT_CHARS,
  truncateEvidenceForTokenBudget,
  validateAIAnalysisOutput,
  wrapUntrustedEvidenceXml,
} from '../../domain/aiAnalyzer.ts';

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
}
