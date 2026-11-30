import type { AdvertisedClaim, EvidenceRecord } from '../types/trulense';
import { CLAIM_CATEGORY_LABELS, VERDICT_META } from '../styles/tokens';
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
      onClick={() => onInspectEvidence(claim.id)}
      className={`flex h-full cursor-pointer flex-col justify-between rounded-md border border-[#E2E8F0] border-l-4 ${leftAccent} bg-white p-4 transition-colors hover:border-[#1D4ED8] ${className}`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-bold tracking-[0.08em] text-[#475569] uppercase">
            {CLAIM_CATEGORY_LABELS[claim.category]}
          </h3>
          <VerdictBadge status={claim.alignment} compact />
        </div>

        <p className="mt-2 line-clamp-2 text-sm font-semibold text-[#0F172A]">
          &ldquo;{claim.claimText}&rdquo;
        </p>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#475569]">
          {claim.summaryFinding}
        </p>
      </div>

      <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5">
        <div>
          <div className="tabular-nums flex items-center justify-between text-[11px] text-[#475569]">
            <span className="font-semibold text-[#0F172A]">
              Matches {matchPct}% ({claim.supportingCount})
            </span>
            <span>
              Discrepancy {gapPct}% ({claim.contradictingCount})
            </span>
          </div>
          <div
            className="mt-1 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80"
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

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate text-[#475569]">{claim.sourceLabel}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectEvidence(claim.id);
            }}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#1D4ED8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
          >
            <span>Inspect raw evidence ({relatedEvidence.length})</span>
            <ShapeChevronRightIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
