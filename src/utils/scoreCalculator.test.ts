import { describe, expect, it } from 'vitest';
import { calculatePromiseGapScore, SCORING_ALGORITHM_VERSION } from './scoreCalculator';
import type { AdvertisedClaim } from '../types/trulense';

const makeClaim = (
  alignment: AdvertisedClaim['alignment'],
  evidenceStrength: AdvertisedClaim['evidenceStrength'] = 'medium',
): AdvertisedClaim => ({
  id: 'c1',
  category: 'pricing',
  claimText: 'Sample claim',
  sourceLabel: 'Demo',
  alignment,
  evidenceStrength,
  summaryFinding: 'Summary',
  supportingCount: 10,
  contradictingCount: 10,
});

describe('calculatePromiseGapScore', () => {
  it('returns low gap score when all claims are fulfilled with large sample', () => {
    const result = calculatePromiseGapScore(
      [makeClaim('fulfilled', 'high'), makeClaim('fulfilled', 'medium')],
      200,
    );
    expect(result.gapScore).toBeLessThan(20);
    expect(result.gradeLabel).toBe('Low Gap');
    expect(result.confidenceLevel).toBe('High');
    expect(result.algorithmVersion).toBe(SCORING_ALGORITHM_VERSION);
  });

  it('returns high gap score when claims are contradicted with large sample', () => {
    const result = calculatePromiseGapScore(
      [makeClaim('contradicted', 'high'), makeClaim('contradicted', 'high')],
      250,
    );
    expect(result.gapScore).toBeGreaterThanOrEqual(65);
    expect(result.gradeLabel).toBe('High Gap');
  });

  it('applies sample-size damping toward neutral 50 for small samples', () => {
    const smallSample = calculatePromiseGapScore([makeClaim('contradicted', 'high')], 2);
    const largeSample = calculatePromiseGapScore([makeClaim('contradicted', 'high')], 300);
    expect(smallSample.gapScore).toBeLessThan(largeSample.gapScore);
    expect(smallSample.confidenceLevel).toBe('Low');
  });

  it('excludes insufficient_evidence claims from penalty and reports count', () => {
    const result = calculatePromiseGapScore(
      [makeClaim('fulfilled', 'high'), makeClaim('insufficient_evidence', 'low')],
      200,
    );
    expect(result.evaluatedClaimsCount).toBe(1);
    expect(result.insufficientClaimsCount).toBe(1);
  });

  it('returns neutral fallback score when claims array is empty or all insufficient', () => {
    const emptyResult = calculatePromiseGapScore([], 100);
    expect(emptyResult.gapScore).toBe(50);
    expect(emptyResult.alignmentScore).toBe(50);
    expect(emptyResult.confidenceLevel).toBe('Low');
    expect(emptyResult.evaluatedClaimsCount).toBe(0);

    const allInsufficient = calculatePromiseGapScore([makeClaim('insufficient_evidence')], 100);
    expect(allInsufficient.gapScore).toBe(50);
    expect(allInsufficient.insufficientClaimsCount).toBe(1);
  });

  it('handles negative sample size safely without NaN or out-of-range scores', () => {
    const result = calculatePromiseGapScore([makeClaim('partial', 'medium')], -25);
    expect(result.gapScore).toBeGreaterThanOrEqual(0);
    expect(result.gapScore).toBeLessThanOrEqual(100);
    expect(result.confidenceLevel).toBe('Low');
  });
});
