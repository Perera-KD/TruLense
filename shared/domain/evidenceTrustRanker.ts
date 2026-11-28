import type {
  EvidenceProvenance,
  EvidenceRecord,
  EvidenceType,
  SentimentPolarity,
} from './types.ts';
import { sanitizeExternalUrl } from './urlSanitizer.ts';

export interface RankedEvidence {
  record: EvidenceRecord;
  trustScore: number;
  trustReason: string;
}

export interface StrongestEvidenceOptions {
  /**
   * When true (for static demo-only companies), `demo_sample` items may be shown
   * if no `verified` items exist. `pending`, `pending_review`, `rejected`, and
   * `unverified` items are ALWAYS excluded regardless of this flag.
   */
  allowDemoSample?: boolean;
}

const EVIDENCE_TYPE_WEIGHT: Record<EvidenceType, number> = {
  independent_report: 30,
  advertised_claim: 20,
  customer_experience: 10,
};

const PROVENANCE_WEIGHT: Record<EvidenceProvenance, number> = {
  independent_source: 20,
  user_submitted: 10,
  demo_seed: 5,
};

const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  independent_report: 'Independent report',
  advertised_claim: 'Advertised claim',
  customer_experience: 'Customer experience',
};

const PROVENANCE_LABELS: Record<EvidenceProvenance, string> = {
  independent_source: 'Independent source',
  user_submitted: 'User-submitted',
  demo_seed: 'Demo seed',
};

export function formatProvenanceLabel(provenance: EvidenceProvenance): string {
  return PROVENANCE_LABELS[provenance];
}

export function formatEvidenceTypeLabel(evidenceType: EvidenceType): string {
  return EVIDENCE_TYPE_LABELS[evidenceType];
}

export function isEvidenceEligibleForHighlight(
  record: EvidenceRecord,
  options: StrongestEvidenceOptions = {},
): boolean {
  if (record.verificationStatus === 'verified') {
    return true;
  }
  if (options.allowDemoSample && record.verificationStatus === 'demo_sample') {
    return true;
  }
  return false;
}

export function computeEvidenceTrustScore(record: EvidenceRecord): RankedEvidence {
  const statusWeight = record.verificationStatus === 'verified' ? 100 : 40;
  const typeWeight = EVIDENCE_TYPE_WEIGHT[record.evidenceType] ?? 10;
  const provenanceWeight = PROVENANCE_WEIGHT[record.provenance] ?? 5;
  const hasValidHttpsUrl = Boolean(record.sourceUrl && sanitizeExternalUrl(record.sourceUrl));
  const urlWeight = hasValidHttpsUrl ? 15 : 0;

  const trustScore = statusWeight + typeWeight + provenanceWeight + urlWeight;

  const parts = [
    record.verificationStatus === 'verified' ? 'Verified' : 'Demo sample',
    EVIDENCE_TYPE_LABELS[record.evidenceType],
    PROVENANCE_LABELS[record.provenance],
    hasValidHttpsUrl ? 'HTTPS source linked' : 'No external source URL',
  ];

  return {
    record,
    trustScore,
    trustReason: parts.join(' · '),
  };
}

/**
 * Deterministically ranks eligible evidence by trustworthiness (not recency or sentiment alone),
 * breaking ties by publishedOrSubmittedAt descending, then record.id ascending.
 */
export function rankEvidenceByTrust(
  records: readonly EvidenceRecord[],
  options: StrongestEvidenceOptions = {},
): RankedEvidence[] {
  return records
    .filter((record) => isEvidenceEligibleForHighlight(record, options))
    .map((record) => computeEvidenceTrustScore(record))
    .sort((a, b) => {
      if (b.trustScore !== a.trustScore) {
        return b.trustScore - a.trustScore;
      }
      const dateCmp = b.record.publishedOrSubmittedAt.localeCompare(
        a.record.publishedOrSubmittedAt,
      );
      if (dateCmp !== 0) {
        return dateCmp;
      }
      return a.record.id.localeCompare(b.record.id);
    });
}

export function selectStrongestEvidence(
  records: readonly EvidenceRecord[],
  polarity: SentimentPolarity,
  options: StrongestEvidenceOptions = {},
): RankedEvidence | null {
  const filtered = records.filter((r) => r.polarity === polarity);
  const ranked = rankEvidenceByTrust(filtered, options);
  return ranked[0] ?? null;
}
