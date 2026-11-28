import { useRef, useState } from 'react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';
import { CLAIM_CATEGORY_LABELS, UI_BUTTON_PRIMARY, UI_BUTTON_SECONDARY } from '../styles/tokens';
import type {
  ClaimCategory,
  DemoCompany,
  EvidenceType,
  SentimentPolarity,
} from '../types/trulense';
import {
  ApiError,
  type SubmitEvidencePayload,
  type SubmitEvidenceResult,
} from '../services/companyService';
import {
  ShapeAlertCircleIcon,
  ShapeCheckIcon,
  ShapeCloseIcon,
  ShapeSubmitIcon,
} from './icons/ShapeIcons';

interface SubmissionModalProps {
  isOpen: boolean;
  companies: DemoCompany[];
  defaultCompanyId: string;
  cognitoEnabled?: boolean;
  isAuthenticated?: boolean;
  onSignIn?: () => void;
  onClose: () => void;
  onSubmitEvidence: (payload: SubmitEvidencePayload) => Promise<SubmitEvidenceResult>;
}

interface FormErrors {
  companyId?: string;
  sourceUrl?: string;
  summary?: string;
}

export function SubmissionModal(props: SubmissionModalProps) {
  if (!props.isOpen) return null;
  return <SubmissionModalDialog {...props} />;
}

function SubmissionModalDialog({
  isOpen,
  companies,
  defaultCompanyId,
  cognitoEnabled = false,
  isAuthenticated = false,
  onSignIn,
  onClose,
  onSubmitEvidence,
}: SubmissionModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [companyId, setCompanyId] = useState(defaultCompanyId);
  const [category, setCategory] = useState<ClaimCategory>('pricing');
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('customer_experience');
  const [polarity, setPolarity] = useState<SentimentPolarity | 'neutral'>('negative');
  const [sourceUrl, setSourceUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitState, setSubmitState] = useState<'idle' | 'submitting' | 'success' | 'error'>(
    'idle',
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [authRequiredError, setAuthRequiredError] = useState(false);
  const [lastResult, setLastResult] = useState<SubmitEvidenceResult | null>(null);

  useDialogFocusTrap({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
    lockBodyScroll: true,
  });

  if (!isOpen) return null;

  const activeCompanyId = companies.some((c) => c.id === companyId)
    ? companyId
    : defaultCompanyId;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (!activeCompanyId) {
      next.companyId = 'Select a company.';
    }
    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl.length > 0 && !sanitizeExternalUrl(trimmedUrl)) {
      next.sourceUrl = 'Provide a valid https:// source URL.';
    } else if (
      (evidenceType === 'advertised_claim' || evidenceType === 'independent_report') &&
      !trimmedUrl
    ) {
      next.sourceUrl = 'Source URL (https://) is required for claims and independent reports.';
    }
    if (summary.trim().length < 20) {
      next.summary = 'Provide at least 20 characters.';
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setAuthRequiredError(false);
    const validationErrors = validate();
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setSubmitState('error');
      return;
    }

    setSubmitState('submitting');
    try {
      const result = await onSubmitEvidence({
        companyId: activeCompanyId,
        category,
        evidenceType,
        polarity,
        sourceUrl: sourceUrl.trim() || undefined,
        description: summary.trim(),
      });
      setLastResult(result);
      setSubmitState('success');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthRequiredError(true);
        setServerError(
          err.status === 401
            ? 'Authentication required. Please sign in to submit evidence.'
            : 'Access denied. Your account is not authorized for this action.',
        );
      } else if (err instanceof ApiError && err.status === 409) {
        setServerError(err.message || 'Duplicate evidence submission already exists.');
      } else {
        setServerError(err instanceof Error ? err.message : 'Submission failed.');
      }
      setSubmitState('error');
    }
  };

  const handleReset = () => {
    setSourceUrl('');
    setSummary('');
    setErrors({});
    setServerError(null);
    setAuthRequiredError(false);
    setLastResult(null);
    setSubmitState('idle');
  };

  const selectedCompany = companies.find((c) => c.id === activeCompanyId) ?? companies[0];
  const selectedCompanyName = selectedCompany?.name ?? 'Selected Company';
  const urlPlaceholder = selectedCompany?.websiteDisplay
    ? `https://${selectedCompany.websiteDisplay}/pricing`
    : 'https://example.com/pricing';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-modal-title"
        className="animate-tl-modal flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl focus:outline-none"
      >
        {/* 1) Header: Title, 1-line helper subtitle, and accessible close button */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-5 sm:px-8">
          <div>
            <h2 id="submission-modal-title" className="font-story text-xl font-bold text-[#0F172A]">
              Submit Claim or Evidence
            </h2>
            <p className="mt-1 text-xs text-[#475569]">
              Pre-filled for <strong>{selectedCompanyName}</strong> · Entries are sanitized,
              marked <strong>pending review</strong>, and do not affect the Promise Gap Score until
              verified by a moderator.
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

        {/* 2) Scrollable Body with Generous gap-5 Form Groups */}
        {submitState === 'success' && lastResult ? (
          <div className="p-6 sm:p-8">
            <div className="rounded-md border border-[#0D9488]/35 bg-[#0D9488]/10 p-5 text-sm text-[#0F766E]">
              <div className="flex items-start gap-3">
                <ShapeCheckIcon className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">
                    {lastResult.persistedToApi
                      ? 'Submitted for moderation review (Pending)'
                      : 'Validation passed (Demo Preview)'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Entry for <strong>{selectedCompanyName}</strong> passed validation
                    {lastResult.persistedToApi
                      ? ' and received pending status. It will not affect the Promise Gap Score until approved by a moderator.'
                      : ' (API mode not active; not persisted to backend).'}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button type="button" onClick={handleReset} className={UI_BUTTON_SECONDARY}>
                Submit another
              </button>
              <button type="button" onClick={onClose} className={UI_BUTTON_PRIMARY}>
                <ShapeCheckIcon className="h-[18px] w-[18px] shrink-0" />
                <span>Close preview</span>
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6 sm:px-8">
              {submitState === 'error' && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]"
                >
                  <div className="flex items-center gap-2.5">
                    <ShapeAlertCircleIcon className="h-4 w-4 shrink-0" />
                    <span>{serverError ?? 'Please correct the highlighted fields below.'}</span>
                  </div>
                  {authRequiredError && cognitoEnabled && !isAuthenticated && onSignIn && (
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="rounded border border-[#B91C1C] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      Sign in
                    </button>
                  )}
                </div>
              )}

              {/* Group A: Company & Audit Dimension */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sub-company"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Company
                  </label>
                  <select
                    id="sub-company"
                    value={activeCompanyId}
                    onChange={(e) => setCompanyId(e.target.value)}
                    className="mt-1.5 min-h-11 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {errors.companyId && (
                    <p className="mt-1 text-xs text-[#DC2626]">{errors.companyId}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="sub-category"
                    className="block text-xs font-semibold text-[#0F172A]"
                  >
                    Audit dimension / category
                  </label>
                  <select
                    id="sub-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ClaimCategory)}
                    className="mt-1.5 min-h-11 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {(
                      ['pricing', 'support', 'privacy', 'reliability', 'cancellation'] as const
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {CLAIM_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Group B: Evidence Framing (What Was Promised vs What Actually Happened) */}
              <div className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="block text-xs font-semibold text-[#0F172A]">
                      What are you submitting?
                    </span>
                    <div className="mt-2 flex flex-wrap gap-4">
                      {(
                        [
                          { id: 'customer_experience', label: 'What Actually Happened (Experience)' },
                          { id: 'advertised_claim', label: 'What Was Promised (Claim)' },
                          { id: 'independent_report', label: 'Independent Report (URL required)' },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.id}
                          className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0F172A]"
                        >
                          <input
                            type="radio"
                            name="recordType"
                            value={opt.id}
                            checked={evidenceType === opt.id}
                            onChange={() => setEvidenceType(opt.id)}
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="sub-polarity"
                      className="block text-xs font-semibold text-[#0F172A]"
                    >
                      Outcome
                    </label>
                    <select
                      id="sub-polarity"
                      value={polarity}
                      onChange={(e) =>
                        setPolarity(e.target.value as SentimentPolarity | 'neutral')
                      }
                      className="mt-1.5 min-h-10 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A]"
                    >
                      <option value="positive">Positive / Matched</option>
                      <option value="negative">Negative / Discrepancy</option>
                      <option value="neutral">Neutral</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Group C: Description */}
              <div>
                <label
                  htmlFor="sub-summary"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  {evidenceType === 'advertised_claim'
                    ? 'What was promised (quote or policy summary)'
                    : evidenceType === 'independent_report'
                      ? 'Independent report findings (summary)'
                      : 'What actually happened (avoid emails, phone numbers, or order IDs)'}
                </label>
                <textarea
                  id="sub-summary"
                  rows={4}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Describe the specific promise or customer outcome (at least 20 characters)..."
                  className="mt-1.5 w-full rounded-md border border-[#E2E8F0] p-3 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#475569] focus:border-[#1D4ED8] focus:outline-none"
                />
                {errors.summary && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.summary}</p>
                )}
              </div>

              {/* Group D: Source / Proof URL */}
              <div>
                <label htmlFor="sub-url" className="block text-xs font-semibold text-[#0F172A]">
                  Source or proof URL (https:// — optional for personal experiences)
                </label>
                <input
                  id="sub-url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder={urlPlaceholder}
                  className="mt-1.5 min-h-11 w-full rounded-md border border-[#E2E8F0] px-3 text-sm text-[#0F172A] placeholder:text-[#475569] focus:border-[#1D4ED8] focus:outline-none"
                />
                {errors.sourceUrl && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.sourceUrl}</p>
                )}
              </div>
            </div>

            {/* 3) Sticky Footer */}
            <div className="flex items-center justify-end gap-3 border-t border-[#E2E8F0] bg-[#F4F6F9] px-6 py-4 sm:px-8">
              <button type="button" onClick={onClose} className={UI_BUTTON_SECONDARY}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitState === 'submitting'}
                className={UI_BUTTON_PRIMARY}
              >
                {submitState === 'submitting' ? (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                    aria-hidden="true"
                  />
                ) : (
                  <ShapeSubmitIcon className="h-[18px] w-[18px] shrink-0" />
                )}
                <span>{submitState === 'submitting' ? 'Submitting...' : 'Submit evidence'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
