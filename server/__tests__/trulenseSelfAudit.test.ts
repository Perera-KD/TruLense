import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildTruLenseDemoCompany,
  buildTruLenseEvidenceRecords,
  TRULENSE_COMPANY_ID,
  TRULENSE_SELF_AUDIT,
} from '../../shared/data/trulenseSelfAudit.ts';
import { calculatePromiseGapScore } from '../../shared/domain/scoreCalculator.ts';
import {
  countLedgerRowSupport,
  countMappedLedgerRows,
  toAdvertisedClaims,
} from '../../shared/domain/selfAuditTypes.ts';
import { CompanyService } from '../application/companyService.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';

describe('TruLense self-audit ledger mapping and deterministic scoring', () => {
  it('maps every Before and After claim to real repository ledger/report files and BP IDs', () => {
    const repoRoot = resolve(process.cwd());

    for (const snapshotKey of ['before', 'after'] as const) {
      const snapshot = TRULENSE_SELF_AUDIT.snapshots[snapshotKey];
      expect(snapshot.claims.length).toBe(5);

      for (const claim of snapshot.claims) {
        expect(claim.ledgerRows.length).toBeGreaterThan(0);

        for (const row of claim.ledgerRows) {
          const fullPath = resolve(repoRoot, row.sourceFile);
          expect(existsSync(fullPath)).toBe(true);

          const fileContent = readFileSync(fullPath, 'utf8');
          if (snapshotKey === 'after') {
            expect(fileContent).toContain(`## ${row.bpId}`);
            expect(fileContent).toContain(`- status: ${row.ledgerStatus}`);
          } else {
            expect(fileContent).toContain(row.bpId.replace('FND01-FND03', 'FND01'));
          }
        }
      }
    }
  });

  it('derives sample sizes and claim counts strictly from mapped ledger rows without invention', () => {
    const beforeCompany = buildTruLenseDemoCompany('before');
    const afterCompany = buildTruLenseDemoCompany('after');

    expect(beforeCompany.evidenceSampleSize).toBe(
      countMappedLedgerRows(TRULENSE_SELF_AUDIT.snapshots.before),
    );
    expect(afterCompany.evidenceSampleSize).toBe(
      countMappedLedgerRows(TRULENSE_SELF_AUDIT.snapshots.after),
    );
    expect(beforeCompany.evidenceSampleSize).toBe(13);
    expect(afterCompany.evidenceSampleSize).toBe(20);

    // Every claim's supporting/contradicting count must match deterministic row count
    for (const snapshotKey of ['before', 'after'] as const) {
      const snap = TRULENSE_SELF_AUDIT.snapshots[snapshotKey];
      const advertised = toAdvertisedClaims(snap.claims);
      for (let i = 0; i < snap.claims.length; i += 1) {
        const expectedCounts = countLedgerRowSupport(snap.claims[i].ledgerRows);
        expect(advertised[i].supportingCount).toBe(expectedCounts.supportingCount);
        expect(advertised[i].contradictingCount).toBe(expectedCounts.contradictingCount);
      }
    }
  });

  it('reproduces identical deterministic Promise Gap Scores across direct calls and CompanyService', async () => {
    const beforeCompany = buildTruLenseDemoCompany('before');
    const afterCompany = buildTruLenseDemoCompany('after');

    const beforeScore1 = calculatePromiseGapScore(
      beforeCompany.claims,
      beforeCompany.evidenceSampleSize,
    );
    const beforeScore2 = calculatePromiseGapScore(
      beforeCompany.claims,
      beforeCompany.evidenceSampleSize,
    );
    expect(beforeScore1).toEqual(beforeScore2);
    expect(beforeScore1.gapScore).toBe(55);
    expect(beforeScore1.alignmentScore).toBe(45);
    expect(beforeScore1.confidenceLevel).toBe('Low');

    const afterScore = calculatePromiseGapScore(
      afterCompany.claims,
      afterCompany.evidenceSampleSize,
    );
    expect(afterScore.gapScore).toBe(43);
    expect(afterScore.alignmentScore).toBe(57);
    expect(afterScore.confidenceLevel).toBe('Low');
    expect(afterScore.gapScore).toBeLessThan(beforeScore1.gapScore);

    // Verify CompanyService.getCompanyScore matches the exact After deterministic score
    const store = new LocalJsonStore(null);
    const companyService = new CompanyService(store, store);
    const apiScore = await companyService.getCompanyScore(TRULENSE_COMPANY_ID);
    expect(apiScore.score).toEqual(afterScore);
  });

  it('handles missing/unverified AWS deployment evidence honestly as insufficient_evidence', () => {
    const afterCompany = buildTruLenseDemoCompany('after');
    const awsLiveClaim = afterCompany.claims.find((c) => c.id === 'tl-aws-live');
    expect(awsLiveClaim).toBeDefined();
    expect(awsLiveClaim?.alignment).toBe('insufficient_evidence');
    expect(awsLiveClaim?.supportingCount).toBe(0);
    expect(awsLiveClaim?.contradictingCount).toBe(0);

    const score = calculatePromiseGapScore(afterCompany.claims, afterCompany.evidenceSampleSize);
    expect(score.insufficientClaimsCount).toBe(1);
    expect(score.confidenceLevel).toBe('Low');

    const evidence = buildTruLenseEvidenceRecords('after');
    const unverifiedRows = evidence.filter((e) => e.category === 'cancellation');
    expect(unverifiedRows.length).toBe(3);
    expect(unverifiedRows.every((r) => r.verificationStatus === 'unverified')).toBe(true);
  });
});
