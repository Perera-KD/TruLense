import { useRef, useState } from 'react';
import {
  extractClaimsFromPageContent,
  type DataSourceMode,
} from '../services/companyService';
import type { ClaimExtractionResponse, DemoCompany } from '../types/trulense';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { CLAIM_CATEGORY_LABELS, UI_BUTTON_PRIMARY, UI_BUTTON_SECONDARY } from '../styles/tokens';
import { ShapeCloseIcon } from './icons/ShapeIcons';

interface ClaimExtractorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  company: DemoCompany;
  dataSource: DataSourceMode;
}

export function ClaimExtractorPanel(props: ClaimExtractorPanelProps) {
  if (!props.isOpen) return null;
  return <ClaimExtractorDialog {...props} />;
}

function ClaimExtractorDialog({
  isOpen,
  onClose,
  company,
  dataSource,
}: ClaimExtractorPanelProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [sourceLabel, setSourceLabel] = useState('Company-provided pricing/terms');
  const [pageContent, setPageContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimExtractionResponse | null>(null);

  useDialogFocusTrap({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
    lockBodyScroll: true,
  });

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pageContent.trim();
    if (trimmed.length < 40) {
      setError('Please paste at least 40 characters of pricing or terms-page content.');
      return;
    }
    if (trimmed.length > 20000) {
      setError('Pasted content exceeds the 20,000 character limit.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const response = await extractClaimsFromPageContent(
        company,
        { pageContent: trimmed, sourceLabel },
        dataSource,
      );
      setResult(response);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Claim extraction is currently unavailable.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const trimmedLength = pageContent.trim().length;
  const extraction = result?.extraction ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-extractor-modal-title"
        data-testid="claim-extractor-panel"
        className="animate-tl-modal flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white text-xs text-[#0F172A] shadow-2xl focus:outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-5 sm:px-8">
          <div>
            <h2
              id="claim-extractor-modal-title"
              className="font-story text-xl font-bold text-[#0F172A]"
            >
              Analyze Custom Terms / SLA
            </h2>
            <p className="mt-1 text-xs text-[#475569]">
              Paste pricing, SLA, or policy text for <strong>{company.name}</strong> to pull out
              structured claims without affecting the Promise Gap Score.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="tl-spring-btn inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-md text-[#475569] hover:bg-[#F4F6F9] hover:text-[#0F172A]"
          >
            <ShapeCloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 sm:px-8">
          <form onSubmit={(e) => void handleExtract(e)} className="space-y-4">
            <div>
              <label
                htmlFor={`extract-source-${company.id}`}
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Source type
              </label>
              <select
                id={`extract-source-${company.id}`}
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                className="mt-1.5 min-h-10 w-full rounded-md border border-[#E2E8F0] bg-[#F4F6F9] px-3 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              >
                <option value="Company-provided pricing/terms">Company-provided pricing/terms</option>
                <option value="User-supplied policy text">User-supplied policy text</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`extract-content-${company.id}`}
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Paste pricing or terms-page text (40–20,000 chars)
                </label>
                <span
                  className={`tabular-nums text-[11px] font-medium ${
                    trimmedLength > 20000
                      ? 'text-[#B91C1C]'
                      : trimmedLength >= 40
                        ? 'text-[#0F766E]'
                        : 'text-[#475569]'
                  }`}
                >
                  {trimmedLength.toLocaleString()} / 20,000
                </span>
              </div>
              <textarea
                id={`extract-content-${company.id}`}
                rows={5}
                value={pageContent}
                onChange={(e) => setPageContent(e.target.value)}
                placeholder="Paste pricing, SLA, cancellation, privacy, or support promises here..."
                className="mt-1.5 min-h-28 w-full rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-3 text-xs leading-relaxed text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button type="button" onClick={onClose} className={UI_BUTTON_SECONDARY}>
                Cancel
              </button>
              <button type="submit" disabled={isLoading} className={UI_BUTTON_PRIMARY}>
                {isLoading ? 'Extracting claims...' : 'Extract claims'}
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 px-3 py-2.5 text-xs font-medium text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {result && result.status === 'unavailable' && (
            <div
              role="status"
              className="rounded-md border border-[#D97706]/35 bg-[#F4F6F9] px-3 py-2.5 text-xs text-[#0F172A]"
            >
              {result.reason ?? 'Claim extraction is currently unavailable.'}
            </div>
          )}

          {extraction && (
            <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#0F172A]">
                  Extracted Claims ({extraction.extractedClaims.length}) · {extraction.sourceLabel}
                </p>
                <span className="text-[11px] font-medium text-[#B45309]">
                  Unverified · Requires evidence review
                </span>
              </div>

              {extraction.extractedClaims.length === 0 ? (
                <p className="rounded-md border border-dashed border-[#E2E8F0] bg-[#F4F6F9] p-3 text-[#475569]">
                  No structured claims were extracted from the supplied text.
                </p>
              ) : (
                <ul className="space-y-2">
                  {extraction.extractedClaims.map((claim, idx) => (
                    <li
                      key={`${claim.category}-${idx}`}
                      className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9]/60 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#1D4ED8] uppercase">
                          {CLAIM_CATEGORY_LABELS[claim.category]}
                        </span>
                        <span className="text-[11px] text-[#475569]">{claim.sourceSection}</span>
                      </div>
                      <p className="mt-1 font-medium text-[#0F172A]">{claim.claimText}</p>
                      <p className="mt-0.5 text-[11px] text-[#475569]">{claim.confidenceNote}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
