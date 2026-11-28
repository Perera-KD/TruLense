import type {
  AlignmentStatus,
  AdvertisedClaim,
  DeterministicScoreResult,
  EvidenceRecord,
  EvidenceStrength,
} from './types.ts';

const ALIGNMENT_GAP_PENALTY: Record<Exclude<AlignmentStatus, 'insufficient_evidence'>, number> = {
  fulfilled: 8,
  partial: 48,
  contradicted: 88,
};

const STRENGTH_WEIGHT: Record<EvidenceStrength, number> = {
  low: 0.6,
  medium: 1.0,
  high: 1.35,
};

export const SCORING_ALGORITHM_VERSION = 'v1.0.0-demo';

/**
 * Deterministically computes the Promise Gap Score (0 = promises match reality,
 * 100 = severe gap between promises and customer experiences) from structured
 * claim alignments. Kept strictly separate from AI text extraction for auditability.
 */
export function calculatePromiseGapScore(
  claims: AdvertisedClaim[],
  evidenceSampleSize: number,
): DeterministicScoreResult {
  const evaluatedClaims = claims.filter((c) => c.alignment !== 'insufficient_evidence');
  const insufficientClaimsCount = claims.length - evaluatedClaims.length;

  if (evaluatedClaims.length === 0) {
    return {
      gapScore: 50,
      alignmentScore: 50,
      gradeLabel: 'Moderate Gap',
      confidenceLevel: 'Low',
      algorithmVersion: SCORING_ALGORITHM_VERSION,
      evaluatedClaimsCount: 0,
      insufficientClaimsCount,
    };
  }

  let weightedPenaltySum = 0;
  let totalWeight = 0;

  for (const claim of evaluatedClaims) {
    if (claim.alignment === 'insufficient_evidence') continue;
    const weight = STRENGTH_WEIGHT[claim.evidenceStrength];
    weightedPenaltySum += ALIGNMENT_GAP_PENALTY[claim.alignment] * weight;
    totalWeight += weight;
  }

  const rawGap = totalWeight > 0 ? weightedPenaltySum / totalWeight : 50;

  // Sample-size damping (Bayesian shrinkage toward neutral 50 for small sample sizes)
  const priorWeight = 12;
  const effectiveSample = Math.max(0, evidenceSampleSize);
  const dampedGap =
    (rawGap * effectiveSample + 50 * priorWeight) / (effectiveSample + priorWeight);

  const gapScore = Math.round(Math.min(100, Math.max(0, dampedGap)));
  const alignmentScore = 100 - gapScore;

  let gradeLabel: DeterministicScoreResult['gradeLabel'] = 'Low Gap';
  if (gapScore >= 65) gradeLabel = 'High Gap';
  else if (gapScore >= 45) gradeLabel = 'Notable Gap';
  else if (gapScore >= 25) gradeLabel = 'Moderate Gap';

  let confidenceLevel: DeterministicScoreResult['confidenceLevel'] = 'Low';
  if (effectiveSample >= 150 && insufficientClaimsCount === 0) {
    confidenceLevel = 'High';
  } else if (effectiveSample >= 50) {
    confidenceLevel = 'Medium';
  }

  return {
    gapScore,
    alignmentScore,
    gradeLabel,
    confidenceLevel,
    algorithmVersion: SCORING_ALGORITHM_VERSION,
    evaluatedClaimsCount: evaluatedClaims.length,
    insufficientClaimsCount,
  };
}

/**
 * Only human-verified evidence (`verificationStatus === 'verified'`) contributes
 * to verified evidence counts and Promise Gap Score sample-size updates.
 * Pending, rejected, and unverified submissions are strictly excluded.
 */
export function filterVerifiedEvidence(
  records: readonly EvidenceRecord[],
): EvidenceRecord[] {
  return records.filter((record) => record.verificationStatus === 'verified');
}
