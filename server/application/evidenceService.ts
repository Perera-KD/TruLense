import { createHash, randomUUID } from 'node:crypto';
import type {
  ClaimCategory,
  EvidenceRecord,
  EvidenceType,
  ModerationAction,
  ModerationDecisionRecord,
  SentimentPolarity,
} from '../../shared/domain/types.ts';
import { sanitizeExternalUrl } from '../../shared/domain/urlSanitizer.ts';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors.ts';
import { redactPii, sanitizePlainText } from '../domain/piiRedactor.ts';
import type { CompanyRepository, EvidenceRepository } from '../domain/repositories.ts';

export interface SubmitEvidenceInput {
  companyId: unknown;
  category: unknown;
  evidenceType: unknown;
  polarity?: unknown;
  title?: unknown;
  description: unknown;
  sourceUrl?: unknown;
}

export interface ModerateEvidenceInput {
  companyId: unknown;
  evidenceId: unknown;
  action: unknown;
  reason?: unknown;
  moderatorSub: string;
}

const VALID_CATEGORIES = new Set<ClaimCategory>([
  'pricing',
  'support',
  'privacy',
  'reliability',
  'cancellation',
]);

const VALID_EVIDENCE_TYPES = new Set<EvidenceType>([
  'customer_experience',
  'advertised_claim',
  'independent_report',
]);

const VALID_POLARITIES = new Set<SentimentPolarity | 'neutral'>([
  'positive',
  'negative',
  'neutral',
]);

/**
 * Deterministic SHA-256 content hash for evidence deduplication.
 * Normalization rules:
 * - companyId: trimmed, lowercased
 * - category & evidenceType: exact allowlisted enum
 * - description: trimmed, lowercased, consecutive whitespace collapsed to a single space
 */
export function computeEvidenceContentHash(
  companyId: string,
  category: ClaimCategory,
  evidenceType: EvidenceType,
  normalizedDescription: string,
): string {
  const canonical = [
    companyId.trim().toLowerCase(),
    category,
    evidenceType,
    normalizedDescription.trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('|');

  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export class EvidenceService {
  private readonly companyRepo: CompanyRepository;
  private readonly evidenceRepo: EvidenceRepository;

  constructor(companyRepo: CompanyRepository, evidenceRepo: EvidenceRepository) {
    this.companyRepo = companyRepo;
    this.evidenceRepo = evidenceRepo;
  }

  async submitEvidence(input: SubmitEvidenceInput): Promise<EvidenceRecord> {
    const errors: Record<string, string> = {};

    const companyId = typeof input.companyId === 'string' ? input.companyId.trim() : '';
    if (!companyId) {
      errors.companyId = 'companyId is required.';
    }

    const category = typeof input.category === 'string' ? input.category.trim() : '';
    if (!VALID_CATEGORIES.has(category as ClaimCategory)) {
      errors.category = 'category must be one of pricing, support, privacy, reliability, cancellation.';
    }

    const evidenceType =
      typeof input.evidenceType === 'string' ? input.evidenceType.trim() : 'customer_experience';
    if (!VALID_EVIDENCE_TYPES.has(evidenceType as EvidenceType)) {
      errors.evidenceType =
        'evidenceType must be customer_experience, advertised_claim, or independent_report.';
    }

    const polarity = typeof input.polarity === 'string' ? input.polarity.trim() : 'neutral';
    if (!VALID_POLARITIES.has(polarity as SentimentPolarity | 'neutral')) {
      errors.polarity = 'polarity must be positive, negative, or neutral.';
    }

    const rawDescription =
      typeof input.description === 'string' ? sanitizePlainText(input.description) : '';
    if (rawDescription.length < 20 || rawDescription.length > 1500) {
      errors.description = 'description must be between 20 and 1500 characters.';
    }

    let safeSourceUrl: string | null = null;
    if (typeof input.sourceUrl === 'string' && input.sourceUrl.trim().length > 0) {
      const sanitized = sanitizeExternalUrl(input.sourceUrl);
      if (!sanitized) {
        errors.sourceUrl = 'sourceUrl must be a valid https:// URL.';
      } else {
        safeSourceUrl = sanitized;
      }
    } else if (evidenceType === 'advertised_claim' || evidenceType === 'independent_report') {
      errors.sourceUrl = 'sourceUrl (https://) is required for claims and independent reports.';
    }

    const rawTitle =
      typeof input.title === 'string' && input.title.trim().length > 0
        ? sanitizePlainText(input.title)
        : rawDescription.slice(0, 72);
    if (rawTitle.length < 3 || rawTitle.length > 120) {
      errors.title = 'title must be between 3 and 120 characters.';
    }

    if (Object.keys(errors).length > 0) {
      throw new ValidationError('Invalid evidence submission payload.', errors);
    }

    const company = await this.companyRepo.findById(companyId);
    if (!company) {
      throw new NotFoundError(`Company "${companyId}" was not found.`);
    }

    const titleRedacted = redactPii(rawTitle);
    const descRedacted = redactPii(rawDescription);

    const contentHash = computeEvidenceContentHash(
      company.id,
      category as ClaimCategory,
      evidenceType as EvidenceType,
      descRedacted.text,
    );

    const existing = await this.evidenceRepo.findByContentHash(company.id, contentHash);
    if (existing) {
      throw new ConflictError(
        'Duplicate evidence submission: an identical record already exists for this company and category.',
      );
    }

    const record: EvidenceRecord = {
      id: `ev-${randomUUID()}`,
      companyId: company.id,
      category: category as ClaimCategory,
      evidenceType: evidenceType as EvidenceType,
      polarity: polarity as SentimentPolarity | 'neutral',
      title: titleRedacted.text,
      description: descRedacted.text,
      sourceUrl: safeSourceUrl,
      sourcePlatform: 'Community Submission (Local)',
      publishedOrSubmittedAt: new Date().toISOString(),
      provenance: 'user_submitted',
      verificationStatus: 'pending',
      piiRedacted: titleRedacted.redacted || descRedacted.redacted,
      contentHash,
    };

    // Pending submissions must NOT increment evidenceSampleSize until verified by a moderator.
    return this.evidenceRepo.save(record);
  }

  async listPendingEvidence(): Promise<EvidenceRecord[]> {
    return this.evidenceRepo.listByVerificationStatus('pending');
  }

  async moderateEvidence(input: ModerateEvidenceInput): Promise<EvidenceRecord> {
    const errors: Record<string, string> = {};

    const companyId = typeof input.companyId === 'string' ? input.companyId.trim() : '';
    if (!companyId) {
      errors.companyId = 'companyId is required.';
    }

    const evidenceId = typeof input.evidenceId === 'string' ? input.evidenceId.trim() : '';
    if (!evidenceId) {
      errors.evidenceId = 'evidenceId is required.';
    }

    const action = typeof input.action === 'string' ? input.action.trim() : '';
    if (action !== 'approve' && action !== 'reject') {
      errors.action = 'action must be approve or reject.';
    }

    const rawReason =
      typeof input.reason === 'string' ? sanitizePlainText(input.reason) : '';
    if (action === 'reject' && (rawReason.length < 5 || rawReason.length > 500)) {
      errors.reason = 'Rejection reason must be between 5 and 500 characters.';
    } else if (rawReason.length > 500) {
      errors.reason = 'Reason must be 500 characters or fewer.';
    }

    const moderatorSub = input.moderatorSub.trim();
    if (!moderatorSub) {
      errors.moderatorSub = 'moderatorSub is required.';
    }

    if (Object.keys(errors).length > 0) {
      throw new ValidationError('Invalid moderation decision payload.', errors);
    }

    const company = await this.companyRepo.findById(companyId);
    if (!company) {
      throw new NotFoundError(`Company "${companyId}" was not found.`);
    }

    const typedAction = action as ModerationAction;
    const decision: ModerationDecisionRecord = {
      action: typedAction,
      moderatorSub,
      decidedAt: new Date().toISOString(),
      reason: rawReason.length > 0 ? rawReason : null,
      previousStatus: 'pending',
      newStatus: typedAction === 'approve' ? 'verified' : 'rejected',
    };

    return this.evidenceRepo.applyModerationDecision({
      companyId: company.id,
      evidenceId,
      decision,
      incrementSampleSize: typedAction === 'approve',
    });
  }
}
