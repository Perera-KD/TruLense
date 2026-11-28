import type { AdvertisedClaim, EvidenceRecord } from '../types/trulense';
import { CLAIM_CATEGORY_LABELS, VERDICT_META } from '../styles/tokens';
import { EvidenceChip } from './EvidenceChip';
import { ShapeChevronRightIcon } from './icons/ShapeIcons';
import { VerdictBadge } from './VerdictBadge';

interface GapMeterProps {
  claim: AdvertisedClaim;
  relatedEvidence: EvidenceRecord[];
  onInspectEvidence: (claimId: string) => void;
  className?: string;
}

const LEFT_ACCENT_BORDER: Record<AdvertisedClaim['alignment'], string> = {
  fulfilled: 'border-l-[#0D9488]',
  partial: 'border-l-[#D97706]',
  contradicted: 'border-l-[#DC2626]',
  insufficient_evidence: 'border-l-[#E2E8F0]',
};

/**
 * Standalone elevated card for "Company Promise vs. Customer Reality" with split-panel
 * contrast, bottom-anchored source chips, and a full-width dual-tone progress footer.
 */
export function GapMeter({
  claim,
  relatedEvidence,
  onInspectEvidence,
  className = '',
}: GapMeterProps) {
  const total = claim.supportingCount + claim.contradictingCount;
  const matchPct = total > 0 ? Math.round((claim.supportingCount / total) * 100) : 50;
  const gapPct = 100 - matchPct;
  const meta = VERDICT_META[claim.alignment];
  const leftAccent = LEFT_ACCENT_BORDER[claim.alignment];

  return (
    <article
      className={`flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 border-l-4 ${leftAccent} bg-white p-4 sm:p-5 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06),0_1px_3px_-1px_rgba(15,23,42,0.04)] transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_rgba(15,23,42,0.10)] ${className}`}
    >
      {/* Card Header: Dimension Title + Status Pill */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <h3 className="text-[11px] font-bold tracking-[0.08em] text-[#475569] uppercase">
          {CLAIM_CATEGORY_LABELS[claim.category]}
        </h3>
        <VerdictBadge status={claim.alignment} />
      </div>

      {/* Split-Panel Promise vs Reality with Varied Typographic Scale */}
      <div className="grid flex-1 grid-cols-1 gap-2.5">
        <div className="rounded-xl border border-slate-200/60 bg-slate-50/90 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-wider text-[#1D4ED8] uppercase">
              Company Promise
            </span>
            <EvidenceChip
              variant="citation"
              label={claim.sourceLabel}
              onClick={() => onInspectEvidence(claim.id)}
            />
          </div>
          <p className="font-story mt-2 text-base leading-snug font-semibold text-[#0F172A] sm:text-[17px]">
            &ldquo;{claim.claimText}&rdquo;
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-wider text-[#475569] uppercase">
              Customer Reality
            </span>
            {relatedEvidence[0] && (
              <EvidenceChip
                variant="citation"
                label={relatedEvidence[0].sourcePlatform}
                onClick={() => onInspectEvidence(claim.id)}
              />
            )}
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-[#334155]">
            {claim.summaryFinding}
          </p>
        </div>
      </div>

      {/* Full-Width Dual-Tone Progress Footer + Evidence Drawer Trigger */}
      <div className="mt-3.5 flex flex-col justify-between gap-2.5 border-t border-slate-100 pt-3">
        <div className="w-full">
          <div className="tabular-nums flex items-center justify-between text-xs text-[#475569]">
            <span className="font-semibold text-[#0F172A]">
              Matches {matchPct}%{' '}
              <span className="text-[11px] font-normal text-[#475569]">
                ({claim.supportingCount})
              </span>
            </span>
            <span className="text-[11px] font-medium">
              Discrepancy {gapPct}% ({claim.contradictingCount})
            </span>
          </div>
          <div
            className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
            role="img"
            aria-label={`Promise matches ${matchPct}% vs discrepancy ${gapPct}%`}
          >
            <div
              className={`${meta.barColor} transition-all duration-300 ease-out`}
              style={{ width: `${matchPct}%` }}
            />
            <div
              className="bg-slate-300/80 transition-all duration-300 ease-out"
              style={{ width: `${gapPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onInspectEvidence(claim.id)}
          className="tl-spring-btn inline-flex min-h-9 w-full items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 text-xs font-semibold text-[#1D4ED8] hover:border-[#1D4ED8]/40 hover:bg-white"
        >
          <span>Inspect raw evidence ({relatedEvidence.length})</span>
          <ShapeChevronRightIcon className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}
