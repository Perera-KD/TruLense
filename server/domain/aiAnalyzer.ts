import { createHash } from 'node:crypto';
import type {
  AdvertisedClaim,
  AlignmentStatus,
  EvidenceRecord,
  EvidenceStrength,
} from '../../shared/domain/types.ts';

/**
 * Conservative character ceiling approximating a ~2,500-token input budget
 * (~4 characters per token heuristic; NOT an exact model tokenizer).
 */
export const DEFAULT_AI_MAX_INPUT_CHARS = 10_000;

export interface ClaimAssessment {
  claimId: string;
  alignment: AlignmentStatus;
  evidenceStrength: EvidenceStrength;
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

export interface AIAnalysisInput {
  companyId: string;
  companyName: string;
  claims: AdvertisedClaim[];
  evidence: EvidenceRecord[];
}

export interface TruncatedEvidenceResult {
  items: EvidenceRecord[];
  truncated: boolean;
  originalCount: number;
}

export interface AIAnalyzer {
  analyzeCompany(input: AIAnalysisInput): Promise<AIAnalysisResult>;
}

const VALID_ALIGNMENTS = new Set<AlignmentStatus>([
  'fulfilled',
  'partial',
  'contradicted',
  'insufficient_evidence',
]);

const VALID_STRENGTHS = new Set<EvidenceStrength>(['low', 'medium', 'high']);

/**
 * Computes a deterministic SHA-256 hash of the normalized AI analysis input
 * so unchanged company claim + evidence sets can reuse cached analysis results.
 */
export function computeAnalysisInputHash(input: AIAnalysisInput): string {
  const normalizedClaims = [...input.claims]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((c) => `${c.id}:${c.alignment}:${c.claimText.trim()}`);

  const normalizedEvidence = [...input.evidence]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => `${e.id}:${e.category}:${e.polarity}:${e.description.trim()}`);

  const canonical = JSON.stringify({
    companyId: input.companyId,
    claims: normalizedClaims,
    evidence: normalizedEvidence,
  });

  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Bounds untrusted evidence text to a configurable maximum character budget
 * before sending to an AI provider. Returns truncated flag when items are trimmed or dropped.
 */
export function truncateEvidenceForTokenBudget(
  evidence: EvidenceRecord[],
  maxInputChars: number = DEFAULT_AI_MAX_INPUT_CHARS,
): TruncatedEvidenceResult {
  const budget = Math.max(200, maxInputChars);
  const items: EvidenceRecord[] = [];
  let usedChars = 0;
  let truncated = false;

  for (const record of evidence) {
    const remaining = budget - usedChars;
    if (remaining <= 0) {
      truncated = true;
      break;
    }

    const desc = record.description;
    if (desc.length <= remaining) {
      items.push(record);
      usedChars += desc.length;
    } else {
      truncated = true;
      if (remaining >= 40) {
        items.push({
          ...record,
          description: `${desc.slice(0, remaining - 3)}...`,
        });
      }
      break;
    }
  }

  return {
    items,
    truncated,
    originalCount: evidence.length,
  };
}

/**
 * Escapes XML special characters and wraps untrusted user/scraped content
 * in explicit data delimiters for prompt-injection defense.
 */
export function wrapUntrustedEvidenceXml(id: string, text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<untrusted_evidence id="${id}">${escaped}</untrusted_evidence>`;
}

/**
 * Validates and sanitizes AI provider output:
 * - Rejects any numeric score field if an injected prompt tried to smuggle one.
 * - Filters out hallucinated evidence IDs not present in validEvidenceIds.
 * - Enforces allowlisted enums and bounded string arrays.
 */
export function validateAIAnalysisOutput(
  raw: unknown,
  validClaimIds: Set<string>,
  validEvidenceIds: Set<string>,
): AIAnalysisResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('AI output must be a JSON object.');
  }

  const record = raw as Record<string, unknown>;
  if ('gapScore' in record || 'score' in record) {
    throw new Error('AI output must not include numeric Promise Gap Scores.');
  }

  if (
    typeof record.provider !== 'string' ||
    typeof record.modelId !== 'string' ||
    typeof record.promptVersion !== 'string' ||
    typeof record.companyId !== 'string' ||
    typeof record.summaryNote !== 'string'
  ) {
    throw new Error('AI output missing required metadata or summary fields.');
  }

  const toStringList = (val: unknown, max = 10): string[] => {
    if (!Array.isArray(val)) return [];
    return val
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, max)
      .map((item) => item.trim().slice(0, 240));
  };

  const filterValidIds = (val: unknown): string[] => {
    if (!Array.isArray(val)) return [];
    return val.filter((id): id is string => typeof id === 'string' && validEvidenceIds.has(id));
  };

  const rawAssessments = Array.isArray(record.claimAssessments) ? record.claimAssessments : [];
  const claimAssessments: ClaimAssessment[] = [];

  for (const item of rawAssessments) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    if (typeof a.claimId !== 'string' || !validClaimIds.has(a.claimId)) continue;
    if (typeof a.alignment !== 'string' || !VALID_ALIGNMENTS.has(a.alignment as AlignmentStatus)) {
      continue;
    }
    const strength =
      typeof a.evidenceStrength === 'string' &&
      VALID_STRENGTHS.has(a.evidenceStrength as EvidenceStrength)
        ? (a.evidenceStrength as EvidenceStrength)
        : 'low';

    claimAssessments.push({
      claimId: a.claimId,
      alignment: a.alignment as AlignmentStatus,
      evidenceStrength: strength,
      supportingEvidenceIds: filterValidIds(a.supportingEvidenceIds),
      contradictingEvidenceIds: filterValidIds(a.contradictingEvidenceIds),
      rationale: typeof a.rationale === 'string' ? a.rationale.trim().slice(0, 400) : '',
    });
  }

  return {
    provider: record.provider,
    modelId: record.modelId,
    promptVersion: record.promptVersion,
    companyId: record.companyId,
    summaryNote: record.summaryNote.trim().slice(0, 600),
    positiveThemes: toStringList(record.positiveThemes),
    negativeThemes: toStringList(record.negativeThemes),
    uncertaintyNotes: toStringList(record.uncertaintyNotes),
    claimAssessments,
    injectionFlagged: Boolean(record.injectionFlagged),
  };
}
