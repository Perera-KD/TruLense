import { useState } from 'react';
import {
  extractClaimsFromPageContent,
  type DataSourceMode,
} from '../services/companyService';
import type { ClaimExtractionResponse, DemoCompany } from '../types/trulense';
import { CLAIM_CATEGORY_LABELS, UI_BUTTON_PRIMARY } from '../styles/tokens';

interface ClaimExtractorPanelProps {
  company: DemoCompany;
  dataSource: DataSourceMode;
}

export function ClaimExtractorPanel({ company, dataSource }: ClaimExtractorPanelProps) {
  const [sourceLabel, setSourceLabel] = useState('Company-provided pricing/terms');
  const [pageContent, setPageContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimExtractionResponse | null>(null);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pageContent.trim();
    if (trimmed.length < 40) {
      setError('Please paste at least 40 characters of pricing or terms-page content.');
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
          : 'AI claim extraction is currently unavailable.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const extraction = result?.extraction ?? null;
  const isRealBedrock = extraction?.provider === 'amazon-bedrock';

  return (
    <div
      data-testid="claim-extractor-panel"
      className="mt-5 rounded-md border border-[#E2E8F0] bg-white p-4 text-xs text-[#0F172A]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold tracking-wide text-[#1D4ED8] uppercase">
            AI Claim Extraction (Pasted Pricing / Terms Content)
          </p>
          <p className="mt-0.5 text-[#475569]">
            Paste company-provided or user-supplied policy text to extract structured claims.
            AI-generated claims require verified evidence or human verification and never alter
            the deterministic Promise Gap Score.
          </p>
        </div>
        {extraction && (
          <span
            data-testid="claim-extractor-provider-badge"
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              isRealBedrock
                ? 'border-[#0D9488]/35 bg-[#0D9488]/10 text-[#0F766E]'
                : 'border-[#D97706]/40 bg-[#D97706]/10 text-[#B45309]'
            }`}
          >
            {isRealBedrock
              ? `Amazon Bedrock (${extraction.modelId})`
              : `Mock / Demo (${extraction.modelId})`}
          </span>
        )}
      </div>

      <form onSubmit={(e) => void handleExtract(e)} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor={`extract-source-${company.id}`}
              className="block text-[11px] font-semibold text-[#475569]"
            >
              Content provenance
            </label>
            <select
              id={`extract-source-${company.id}`}
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-md border border-[#E2E8F0] bg-[#F4F6F9] px-2.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            >
              <option value="Company-provided pricing/terms">Company-provided pricing/terms</option>
              <option value="User-supplied policy text">User-supplied policy text</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor={`extract-content-${company.id}`}
              className="block text-[11px] font-semibold text-[#475569]"
            >
              Paste pricing or terms-page text (40–20,000 chars)
            </label>
            <textarea
              id={`extract-content-${company.id}`}
              rows={3}
              value={pageContent}
              onChange={(e) => setPageContent(e.target.value)}
              placeholder="Paste pricing, SLA, cancellation, privacy, or support promises here..."
              className="mt-1 w-full rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-2.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#475569]">
            {dataSource === 'api'
              ? 'API mode: invokes configured backend AIAnalyzer (Bedrock or Mock).'
              : 'Demo mode: runs local mock extraction without calling AWS.'}
          </span>
          <button
            type="submit"
            disabled={isLoading}
            className={UI_BUTTON_PRIMARY}
          >
            {isLoading ? 'Extracting claims...' : 'Extract claims'}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 px-3 py-2 text-xs font-medium text-[#B91C1C]"
        >
          {error}
        </div>
      )}

      {result && result.status === 'unavailable' && (
        <div
          role="status"
          className="mt-3 rounded-md border border-[#D97706]/35 bg-[#F4F6F9] px-3 py-2 text-xs text-[#0F172A]"
        >
          {result.reason ?? 'AI claim extraction is unavailable.'}
        </div>
      )}

      {extraction && (
        <div className="mt-4 space-y-2 border-t border-[#E2E8F0] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#0F172A]">
              Extracted Claims ({extraction.extractedClaims.length}) · Source:{' '}
              {extraction.sourceLabel}
            </p>
            <span className="text-[11px] text-[#B45309]">
              AI-generated · Requires human/evidence verification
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

          {extraction.uncertaintyNotes.length > 0 && (
            <p className="text-[11px] text-[#475569]">
              <strong>Limitations:</strong> {extraction.uncertaintyNotes.join(' ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
