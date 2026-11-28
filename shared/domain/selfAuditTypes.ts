import type {
  AdvertisedClaim,
  ClaimCategory,
  EvidenceRecord,
  EvidenceStrength,
} from './types.ts';

export type SelfAuditSnapshotKey = 'before' | 'after';

export type SelfAuditClassification =
  | 'implemented'
  | 'partially_implemented'
  | 'planned'
  | 'unverified';

export interface LedgerRowRef {
  /** Shard file (e.g., "aws-well-architected-review-ledger/S12.md") or report file */
  sourceFile: string;
  /** Best Practice or Capability ID (e.g., "OPS06-BP01" or "OPS08") */
  bpId: string;
  /** Human-readable title from the ledger or report */
  bpTitle: string;
  /** Exact status recorded in the ledger/report */
  ledgerStatus:
    | 'Implemented'
    | 'Partially Implemented'
    | 'Not Implemented'
    | 'Cannot Determine';
  /** Risk level recorded in the ledger/report */
  riskLevel: 'High' | 'Medium' | 'Low' | 'None';
  /** Retrieval method recorded in the review */
  retrievalMethod: 'mcp_read' | 'internal_knowledge_disclosed';
  /** Observed evidence cited in the ledger/report */
  observedEvidence: string;
  /** Recommendation from the ledger/report */
  recommendation: string;
}

export interface SelfAuditClaimDetail {
  claimId: string;
  category: ClaimCategory;
  promiseAreaLabel: string;
  promiseText: string;
  readmeSource: string;
  classification: SelfAuditClassification;
  evidenceStrength: EvidenceStrength;
  summaryFinding: string;
  remediationEvidence: string[];
  ledgerRows: LedgerRowRef[];
}

export interface SelfAuditSnapshot {
  key: SelfAuditSnapshotKey;
  label: string;
  runId: string;
  reviewDate: string;
  retrievalMethod: 'internal_knowledge_disclosed' | 'mcp_read';
  methodologySummary: string;
  sourceDocument: string;
  workloadStateLabel: string;
  claims: SelfAuditClaimDetail[];
}

export interface TruLenseSelfAudit {
  companyId: string;
  companyName: string;
  slug: string;
  industry: string;
  tagline: string;
  websiteDisplay: string;
  documentationLimitations: string[];
  snapshots: Record<SelfAuditSnapshotKey, SelfAuditSnapshot>;
}

/**
 * Deterministic row-to-count helper so every displayed supporting/contradicting
 * count is strictly derived from mapped ledger row statuses without invention.
 */
export function countLedgerRowSupport(rows: readonly LedgerRowRef[]): {
  supportingCount: number;
  contradictingCount: number;
} {
  let supportingCount = 0;
  let contradictingCount = 0;

  for (const row of rows) {
    if (row.ledgerStatus === 'Implemented') {
      supportingCount += 1;
    } else if (row.ledgerStatus === 'Partially Implemented') {
      supportingCount += 1;
      contradictingCount += 1;
    } else if (row.ledgerStatus === 'Not Implemented') {
      contradictingCount += 1;
    }
    // 'Cannot Determine' contributes 0 to both supporting and contradicting
  }

  return { supportingCount, contradictingCount };
}

export function mapClassificationToAlignment(
  classification: SelfAuditClassification,
): AdvertisedClaim['alignment'] {
  switch (classification) {
    case 'implemented':
      return 'fulfilled';
    case 'partially_implemented':
      return 'partial';
    case 'planned':
      return 'contradicted';
    case 'unverified':
      return 'insufficient_evidence';
  }
}

export function toAdvertisedClaims(
  details: readonly SelfAuditClaimDetail[],
): AdvertisedClaim[] {
  return details.map((detail) => {
    const { supportingCount, contradictingCount } = countLedgerRowSupport(detail.ledgerRows);
    return {
      id: detail.claimId,
      category: detail.category,
      claimText: detail.promiseText,
      sourceLabel: detail.readmeSource,
      alignment: mapClassificationToAlignment(detail.classification),
      evidenceStrength: detail.evidenceStrength,
      summaryFinding: detail.summaryFinding,
      supportingCount,
      contradictingCount,
    };
  });
}

export function countMappedLedgerRows(snapshot: SelfAuditSnapshot): number {
  return snapshot.claims.reduce((sum, claim) => sum + claim.ledgerRows.length, 0);
}

export function toAuditEvidenceRecords(
  companyId: string,
  snapshot: SelfAuditSnapshot,
): EvidenceRecord[] {
  const records: EvidenceRecord[] = [];

  for (const claim of snapshot.claims) {
    for (const row of claim.ledgerRows) {
      const polarity: EvidenceRecord['polarity'] =
        row.ledgerStatus === 'Implemented'
          ? 'positive'
          : row.ledgerStatus === 'Not Implemented'
            ? 'negative'
            : 'neutral';

      records.push({
        id: `${snapshot.key}-${claim.claimId}-${row.bpId.toLowerCase()}`,
        companyId,
        category: claim.category,
        evidenceType: 'independent_report',
        polarity,
        title: `${row.bpId} · ${row.bpTitle} (${row.ledgerStatus})`,
        description: `${row.observedEvidence} Recommendation: ${row.recommendation}`,
        sourceUrl: null,
        sourcePlatform: `${row.sourceFile} (${snapshot.runId})`,
        publishedOrSubmittedAt: snapshot.reviewDate,
        provenance: 'independent_source',
        verificationStatus:
          row.retrievalMethod === 'mcp_read' && row.ledgerStatus !== 'Cannot Determine'
            ? 'verified'
            : 'unverified',
        piiRedacted: false,
      });
    }
  }

  return records;
}
