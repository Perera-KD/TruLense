import { useMemo } from 'react';
import {
  countMappedLedgerRows,
  toAdvertisedClaims,
  type SelfAuditClassification,
  type SelfAuditSnapshotKey,
} from '../../shared/domain/selfAuditTypes.ts';
import { TRULENSE_SELF_AUDIT } from '../../shared/data/trulenseSelfAudit.ts';
import { calculatePromiseGapScore } from '../utils/scoreCalculator';

interface TruLenseSelfAuditPanelProps {
  activeSnapshot: SelfAuditSnapshotKey;
  onSelectSnapshot: (snapshot: SelfAuditSnapshotKey) => void;
  onInspectClaim: (claimId: string) => void;
}

const CLASSIFICATION_META: Record<
  SelfAuditClassification,
  { label: string; badgeClass: string }
> = {
  implemented: {
    label: 'Implemented',
    badgeClass: 'border-[#0D9488]/35 bg-[#0D9488]/10 text-[#0F766E]',
  },
  partially_implemented: {
    label: 'Partially Implemented',
    badgeClass: 'border-[#D97706]/40 bg-[#D97706]/10 text-[#B45309]',
  },
  planned: {
    label: 'Planned',
    badgeClass: 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#B91C1C]',
  },
  unverified: {
    label: 'Unverified',
    badgeClass: 'border-[#E2E8F0] bg-[#F4F6F9] text-[#475569]',
  },
};

export function TruLenseSelfAuditPanel({
  activeSnapshot,
  onSelectSnapshot,
  onInspectClaim,
}: TruLenseSelfAuditPanelProps) {
  const snapshot = TRULENSE_SELF_AUDIT.snapshots[activeSnapshot];

  const comparison = useMemo(() => {
    const beforeSnap = TRULENSE_SELF_AUDIT.snapshots.before;
    const afterSnap = TRULENSE_SELF_AUDIT.snapshots.after;
    const beforeScore = calculatePromiseGapScore(
      toAdvertisedClaims(beforeSnap.claims),
      countMappedLedgerRows(beforeSnap),
    );
    const afterScore = calculatePromiseGapScore(
      toAdvertisedClaims(afterSnap.claims),
      countMappedLedgerRows(afterSnap),
    );
    return {
      beforeScore,
      afterScore,
      beforeRows: countMappedLedgerRows(beforeSnap),
      afterRows: countMappedLedgerRows(afterSnap),
    };
  }, []);

  return (
    <section
      aria-label="TruLense: Auditing Its Own Promises"
      data-testid="trulense-self-audit-panel"
      className="rounded-md border border-[#E2E8F0] bg-white p-6 space-y-6"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-5 lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#1D4ED8] uppercase">
            TruLense: Auditing Its Own Promises
          </p>
          <h2 className="font-story mt-1 text-xl font-bold text-[#0F172A]">
            AWS Well-Architected Review — Before / After Comparison
          </h2>
          <p className="mt-1 text-xs text-[#475569]">
            Every status, score, and count is traced to the actual Well-Architected ledger rows and
            computed via TruLense&apos;s deterministic Promise Gap Score algorithm (
            {comparison.afterScore.algorithmVersion}).
          </p>
        </div>

        {/* Before / After Toggle */}
        <div
          role="group"
          aria-label="Select Well-Architected review snapshot"
          className="inline-flex shrink-0 rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-1"
        >
          <button
            type="button"
            aria-pressed={activeSnapshot === 'before'}
            onClick={() => onSelectSnapshot('before')}
            className={`tl-spring-btn min-h-10 rounded px-3 py-1.5 text-xs font-semibold ${
              activeSnapshot === 'before'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Before (Original Review)
          </button>
          <button
            type="button"
            aria-pressed={activeSnapshot === 'after'}
            onClick={() => onSelectSnapshot('after')}
            className={`tl-spring-btn min-h-10 rounded px-3 py-1.5 text-xs font-semibold ${
              activeSnapshot === 'after'
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            After (Verified Ledger)
          </button>
        </div>
      </div>

      {/* Deterministic Before vs After Score Comparison Strip */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div
          className={`rounded-md border p-4 ${
            activeSnapshot === 'before'
              ? 'border-[#0F172A] bg-[#F4F6F9]'
              : 'border-[#E2E8F0] bg-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#475569] uppercase">
              Before · {TRULENSE_SELF_AUDIT.snapshots.before.runId}
            </span>
            <span className="tabular-nums text-xs font-semibold text-[#475569]">
              {comparison.beforeRows} mapped rows
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-bold text-[#0F172A]">
            Matches {comparison.beforeScore.alignmentScore}% · Gap{' '}
            {comparison.beforeScore.gapScore}/100
          </p>
          <p className="mt-1 text-xs text-[#475569]">
            {comparison.beforeScore.gradeLabel} · Confidence: {comparison.beforeScore.confidenceLevel}{' '}
            · {TRULENSE_SELF_AUDIT.snapshots.before.retrievalMethod}
          </p>
        </div>

        <div
          className={`rounded-md border p-4 ${
            activeSnapshot === 'after'
              ? 'border-[#1D4ED8] bg-[#F4F6F9]'
              : 'border-[#E2E8F0] bg-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1D4ED8] uppercase">
              After · {TRULENSE_SELF_AUDIT.snapshots.after.runId}
            </span>
            <span className="tabular-nums text-xs font-semibold text-[#475569]">
              {comparison.afterRows} mapped rows
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-bold text-[#0F172A]">
            Matches {comparison.afterScore.alignmentScore}% · Gap{' '}
            {comparison.afterScore.gapScore}/100
          </p>
          <p className="mt-1 text-xs text-[#475569]">
            {comparison.afterScore.gradeLabel} · Confidence: {comparison.afterScore.confidenceLevel}{' '}
            · {TRULENSE_SELF_AUDIT.snapshots.after.retrievalMethod}
          </p>
        </div>
      </div>

      {/* Review Metadata & Documentation Limitations */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-4 text-xs">
          <p className="font-semibold tracking-wide text-[#0F172A] uppercase">
            Active Review Metadata ({snapshot.label})
          </p>
          <dl className="mt-2 space-y-1.5 text-[#475569]">
            <div>
              <dt className="inline font-semibold text-[#0F172A]">Review Date: </dt>
              <dd className="inline tabular-nums">{snapshot.reviewDate}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#0F172A]">Run ID: </dt>
              <dd className="inline font-mono">{snapshot.runId}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#0F172A]">Methodology: </dt>
              <dd className="inline">{snapshot.methodologySummary}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#0F172A]">Source Ledger: </dt>
              <dd className="inline font-mono">{snapshot.sourceDocument}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#0F172A]">Workload State: </dt>
              <dd className="inline">{snapshot.workloadStateLabel}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-md border border-[#D97706]/35 bg-[#F4F6F9] p-4 text-xs">
          <p className="font-semibold tracking-wide text-[#B45309] uppercase">
            Documentation &amp; Scope Limitations
          </p>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[#475569]">
            {TRULENSE_SELF_AUDIT.documentationLimitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Claim-to-Ledger Traceability Matrix */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
            Promise-to-Ledger Traceability ({snapshot.claims.length} Audited Promises)
          </h3>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(Object.keys(CLASSIFICATION_META) as SelfAuditClassification[]).map((key) => (
              <span
                key={key}
                className={`rounded-full border px-2 py-0.5 font-semibold ${CLASSIFICATION_META[key].badgeClass}`}
              >
                {CLASSIFICATION_META[key].label}
              </span>
            ))}
          </div>
        </div>

        <ul className="space-y-3">
          {snapshot.claims.map((claim) => {
            const meta = CLASSIFICATION_META[claim.classification];
            return (
              <li
                key={claim.claimId}
                className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9]/60 p-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-[#1D4ED8] uppercase">
                      {claim.promiseAreaLabel} · {claim.readmeSource}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                      {claim.promiseText}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                </div>

                <p className="mt-2 leading-relaxed text-[#334155]">{claim.summaryFinding}</p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {claim.ledgerRows.map((row) => (
                      <button
                        key={`${claim.claimId}-${row.bpId}`}
                        type="button"
                        onClick={() => onInspectClaim(claim.claimId)}
                        className="rounded border border-[#E2E8F0] bg-white px-2 py-1 font-mono text-[11px] text-[#0F172A] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        {row.bpId} ({row.ledgerStatus})
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectClaim(claim.claimId)}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Inspect ledger findings &amp; remediation →
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
