import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { DemoCompany, DeterministicScoreResult, EvidenceRecord } from '../types/trulense';
import { CLAIM_CATEGORY_LABELS } from '../styles/tokens';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { EvidenceChip } from './EvidenceChip';
import { ShapeCloseIcon } from './icons/ShapeIcons';
import { VerdictBadge } from './VerdictBadge';

interface SourceDrawerProps {
  isOpen: boolean;
  company: DemoCompany;
  score: DeterministicScoreResult;
  evidenceRecords: EvidenceRecord[];
  focusedClaimId: string | null;
  onSelectClaim: (claimId: string | null) => void;
  onClose: () => void;
}

/**
 * Layer 3 (On-Demand Evidence Drawer):
 * Displays raw customer quotes, fine-print/source clauses, and deterministic scoring context.
 */
export function SourceDrawer({
  isOpen,
  company,
  score,
  evidenceRecords,
  focusedClaimId,
  onSelectClaim,
  onClose,
}: SourceDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      prev?.focus({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const focusedClaim = focusedClaimId
    ? company.claims.find((c) => c.id === focusedClaimId) ?? null
    : null;

  const visibleQuotes = focusedClaim
    ? evidenceRecords.filter((e) => e.category === focusedClaim.category)
    : evidenceRecords;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end overflow-hidden bg-[#0F172A]/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-drawer-title"
    >
      <div className="animate-tl-drawer flex h-full max-h-screen w-full max-w-lg flex-col overflow-hidden bg-[#F4F6F9] shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#E2E8F0] bg-[#F4F6F9] px-6 py-4">
          <div>
            <p className="text-xs font-semibold text-[#1D4ED8] uppercase">
              {focusedClaim ? 'Evidence & Source Clause' : 'Why this verdict?'}
            </p>
            <h2 id="source-drawer-title" className="mt-1 text-lg font-bold text-[#0F172A]">
              {company.name}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close evidence drawer"
            className="tl-spring-btn inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-white text-[#475569] hover:text-[#0F172A]"
          >
            <ShapeCloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5 text-sm text-[#0F172A]">
          {/* Focused Claim View or Overall Score Context */}
          {focusedClaim ? (
            <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#475569] uppercase">
                  {CLAIM_CATEGORY_LABELS[focusedClaim.category]}
                </span>
                <VerdictBadge status={focusedClaim.alignment} />
              </div>
              <p className="mt-2 border-l-2 border-[#1D4ED8] pl-3 text-sm font-semibold text-[#0F172A]">
                &ldquo;{focusedClaim.claimText}&rdquo;
              </p>
              <p className="mt-2 text-xs text-[#475569]">
                Source clause: <strong>{focusedClaim.sourceLabel}</strong>
              </p>
              <button
                type="button"
                onClick={() => onSelectClaim(null)}
                className="mt-3 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Show all claims &amp; score formula
              </button>
            </div>
          ) : (
            <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#475569] uppercase">
                  Overall Alignment
                </span>
                <span className="tabular-nums text-lg font-bold text-[#0F172A]">
                  Matches {score.alignmentScore}% of claims
                </span>
              </div>
              <div className="mt-2">
                <ConfidenceIndicator
                  level={score.confidenceLevel}
                  sampleSize={company.evidenceSampleSize}
                />
              </div>
              <p className="tabular-nums mt-2 text-xs text-[#475569]">
                Gap Score: {score.gapScore}/100 · Formula {score.algorithmVersion} ·{' '}
                {company.lastUpdatedLabel}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                Numeric scores are calculated deterministically from evaluated claims with
                sample-size damping—never generated by an AI model.
              </p>
            </div>
          )}

          {/* Raw Customer Quotes */}
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
              Raw Customer Evidence ({visibleQuotes.length})
            </h3>
            {visibleQuotes.length === 0 ? (
              <p className="mt-2 rounded-md border border-[#E2E8F0] bg-white p-4 text-xs text-[#475569]">
                No raw customer quotes attached to this dimension yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {visibleQuotes.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-md border border-[#E2E8F0] bg-white p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <EvidenceChip
                        variant={
                          item.polarity === 'positive'
                            ? 'positive'
                            : item.polarity === 'negative'
                              ? 'negative'
                              : 'neutral'
                        }
                      />
                      <span className="tabular-nums text-[#475569]">
                        {item.sourcePlatform} · {item.publishedOrSubmittedAt}
                      </span>
                    </div>
                    <p className="mt-2 font-semibold text-[#0F172A]">{item.title}</p>
                    <p className="mt-1 leading-relaxed text-[#475569]">
                      &ldquo;{item.description}&rdquo;
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!focusedClaim && (
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
                Claims &amp; Named Sources ({company.claims.length})
              </h3>
              <ul className="mt-2 divide-y divide-[#E2E8F0] rounded-md border border-[#E2E8F0] bg-white px-3">
                {company.claims.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#0F172A]">
                        {CLAIM_CATEGORY_LABELS[c.category]}
                      </p>
                      <p className="truncate text-[#475569]">{c.sourceLabel}</p>
                    </div>
                    <VerdictBadge status={c.alignment} compact />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
