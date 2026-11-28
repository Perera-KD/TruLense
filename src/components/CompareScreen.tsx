import { useMemo, useState } from 'react';
import type { ClaimCategory, DemoCompany } from '../types/trulense';
import { calculatePromiseGapScore } from '../utils/scoreCalculator';
import { AUDIT_DIMENSIONS, CLAIM_CATEGORY_LABELS } from '../styles/tokens';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { ShapeEyeIcon, ShapeEyeOffIcon } from './icons/ShapeIcons';
import { VerdictBadge } from './VerdictBadge';

interface CompareScreenProps {
  companies: DemoCompany[];
  initialLeftId: string;
  onOpenCompanyProfile: (companyId: string) => void;
}

const BLIND_LABELS = ['Brand A', 'Brand B', 'Brand C', 'Brand D'];

export function CompareScreen({
  companies,
  initialLeftId,
  onOpenCompanyProfile,
}: CompareScreenProps) {
  const defaultIds = useMemo(() => {
    const initial = [initialLeftId];
    for (const c of companies) {
      if (!initial.includes(c.id) && initial.length < Math.min(3, companies.length)) {
        initial.push(c.id);
      }
    }
    return initial;
  }, [companies, initialLeftId]);

  const [selectedIds, setSelectedIds] = useState<string[]>(defaultIds);
  const [blindMode, setBlindMode] = useState(false);
  const [highlightDifferences, setHighlightDifferences] = useState(false);
  const [mobilePairIndex, setMobilePairIndex] = useState<0 | 1>(0);

  const comparedCompanies = useMemo(
    () =>
      selectedIds
        .slice(0, 4)
        .map((id) => companies.find((c) => c.id === id) ?? companies[0]),
    [companies, selectedIds],
  );

  const companyScores = useMemo(
    () =>
      comparedCompanies.map((c) =>
        calculatePromiseGapScore(c.claims, c.evidenceSampleSize),
      ),
    [comparedCompanies],
  );

  const handleSelectSlot = (slotIdx: number, newId: string) => {
    setSelectedIds((prev) => prev.map((id, idx) => (idx === slotIdx ? newId : id)));
  };

  const handleAddSlot = () => {
    if (selectedIds.length >= 4) return;
    const unused = companies.find((c) => !selectedIds.includes(c.id)) ?? companies[0];
    setSelectedIds((prev) => [...prev, unused.id]);
  };

  const handleRemoveSlot = (slotIdx: number) => {
    if (selectedIds.length <= 2) return;
    setSelectedIds((prev) => prev.filter((_, idx) => idx !== slotIdx));
    setMobilePairIndex(0);
  };

  const getDisplayName = (company: DemoCompany, idx: number) =>
    blindMode ? BLIND_LABELS[idx] ?? `Brand ${idx + 1}` : company.name;

  // Check if a dimension has differing alignment statuses across compared companies
  const isDimensionDifferent = (category: ClaimCategory): boolean => {
    const statuses = comparedCompanies.map(
      (c) => c.claims.find((cl) => cl.category === category)?.alignment ?? 'insufficient_evidence',
    );
    return new Set(statuses).size > 1;
  };

  // On mobile, show 2 companies at a time (either [0, 1] or [2, 3])
  const mobileCompanies =
    mobilePairIndex === 1 && comparedCompanies.length > 2
      ? comparedCompanies.slice(2, 4)
      : comparedCompanies.slice(0, 2);

  return (
    <section
      aria-label="Compare companies"
      className="animate-tl-screen mx-auto max-w-[1440px] space-y-6 px-4 py-6 pb-20 sm:px-6 md:pb-10"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-story text-2xl font-bold tracking-tight text-[#0F172A]">
            Compare promises side by side
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Compare up to 4 brands on desktop (2 on mobile). Use Blind Mode to evaluate claims
            without brand bias.
          </p>
        </div>

        {/* Client-side De-Biasing Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={blindMode}
            onClick={() => setBlindMode((prev) => !prev)}
            className={`tl-spring-btn inline-flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${
              blindMode
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#1D4ED8]'
            }`}
          >
            {blindMode ? (
              <ShapeEyeOffIcon className="h-4 w-4" />
            ) : (
              <ShapeEyeIcon className="h-4 w-4" />
            )}
            <span>Blind Comparison Mode</span>
          </button>

          <button
            type="button"
            aria-pressed={highlightDifferences}
            onClick={() => setHighlightDifferences((prev) => !prev)}
            className={`tl-spring-btn inline-flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${
              highlightDifferences
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#1D4ED8]'
            }`}
          >
            <span>Highlight Differences</span>
          </button>

          {selectedIds.length < 4 && companies.length > selectedIds.length && (
            <button
              type="button"
              onClick={handleAddSlot}
              className="tl-spring-btn hidden min-h-11 items-center rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] md:inline-flex"
            >
              + Add brand ({selectedIds.length}/4)
            </button>
          )}
        </div>
      </div>

      {/* Mobile Pair Switcher when > 2 companies selected */}
      {comparedCompanies.length > 2 && (
        <div className="flex gap-2 md:hidden" role="group" aria-label="Mobile comparison pair">
          <button
            type="button"
            onClick={() => setMobilePairIndex(0)}
            className={`min-h-10 flex-1 rounded-sm border text-xs font-semibold ${
              mobilePairIndex === 0
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-[#E2E8F0] bg-white text-[#475569]'
            }`}
          >
            Brands 1–2
          </button>
          <button
            type="button"
            onClick={() => setMobilePairIndex(1)}
            className={`min-h-10 flex-1 rounded-sm border text-xs font-semibold ${
              mobilePairIndex === 1
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-[#E2E8F0] bg-white text-[#475569]'
            }`}
          >
            Brands 3–{comparedCompanies.length}
          </button>
        </div>
      )}

      {/* Desktop Frozen-Header, Frozen-First-Column Comparison Table (up to 4 brands) */}
      <div className="hidden overflow-x-auto rounded-md border border-[#E2E8F0] bg-white md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#F4F6F9]">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-30 min-w-44 border-r border-[#E2E8F0] bg-[#F4F6F9] px-4 py-3 font-semibold text-[#475569] uppercase"
              >
                Audit Dimension
              </th>
              {comparedCompanies.map((company, idx) => (
                <th key={`${company.id}-${idx}`} scope="col" className="min-w-48 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    {blindMode ? (
                      <span className="text-sm font-bold text-[#0F172A]">
                        {getDisplayName(company, idx)}
                      </span>
                    ) : (
                      <select
                        aria-label={`Select Brand ${idx + 1}`}
                        value={company.id}
                        onChange={(e) => handleSelectSlot(idx, e.target.value)}
                        className="min-h-9 w-full rounded-sm border border-[#E2E8F0] bg-white px-2 text-sm font-semibold text-[#0F172A]"
                      >
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {comparedCompanies.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(idx)}
                        aria-label={`Remove ${getDisplayName(company, idx)}`}
                        className="shrink-0 text-xs text-[#475569] hover:text-[#DC2626]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E2E8F0]">
            {/* Overall Alignment Row */}
            <tr>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r border-[#E2E8F0] bg-white px-4 py-3 font-semibold text-[#0F172A]"
              >
                Overall Match
              </th>
              {companyScores.map((sc, idx) => (
                <td key={`match-${idx}`} className="tabular-nums px-4 py-3 font-bold text-[#0F172A]">
                  Matches {sc.alignmentScore}% (Gap {sc.gapScore}/100)
                </td>
              ))}
            </tr>

            {/* Categorical Confidence Row */}
            <tr>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r border-[#E2E8F0] bg-white px-4 py-3 font-semibold text-[#0F172A]"
              >
                Evidence Confidence
              </th>
              {comparedCompanies.map((company, idx) => (
                <td key={`conf-${idx}`} className="px-4 py-3">
                  <ConfidenceIndicator
                    level={companyScores[idx].confidenceLevel}
                    sampleSize={company.evidenceSampleSize}
                  />
                </td>
              ))}
            </tr>

            {/* Standardized Audit Dimensions */}
            {AUDIT_DIMENSIONS.map((category) => {
              const differs = isDimensionDifferent(category);
              const rowClass =
                highlightDifferences && !differs
                  ? 'opacity-45'
                  : highlightDifferences && differs
                    ? 'bg-[#1D4ED8]/5'
                    : '';

              return (
                <tr key={category} className={rowClass}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-[#E2E8F0] bg-white px-4 py-3 font-semibold text-[#0F172A]"
                  >
                    {CLAIM_CATEGORY_LABELS[category]}
                  </th>
                  {comparedCompanies.map((company, idx) => {
                    const claim = company.claims.find((c) => c.category === category);
                    return (
                      <td key={`${company.id}-${category}-${idx}`} className="px-4 py-3">
                        <VerdictBadge status={claim?.alignment ?? 'insufficient_evidence'} compact />
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {/* Action Row (hidden in Blind Mode to avoid revealing brand name before reveal) */}
            {!blindMode && (
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-[#E2E8F0] bg-white px-4 py-3 font-semibold text-[#475569]"
                >
                  Full Audit
                </th>
                {comparedCompanies.map((company, idx) => (
                  <td key={`open-${company.id}-${idx}`} className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onOpenCompanyProfile(company.id)}
                      className="font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Open {company.name} profile
                    </button>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile 2-Brand Comparison View */}
      <div className="space-y-4 md:hidden">
        <div className="grid grid-cols-2 gap-3">
          {mobileCompanies.map((company, localIdx) => {
            const globalIdx = mobilePairIndex === 1 ? localIdx + 2 : localIdx;
            const sc = companyScores[globalIdx];
            return (
              <div
                key={`${company.id}-${globalIdx}`}
                className="rounded-md border border-[#E2E8F0] bg-white p-3"
              >
                {blindMode ? (
                  <p className="text-sm font-bold text-[#0F172A]">
                    {getDisplayName(company, globalIdx)}
                  </p>
                ) : (
                  <select
                    aria-label={`Mobile Brand ${globalIdx + 1}`}
                    value={company.id}
                    onChange={(e) => handleSelectSlot(globalIdx, e.target.value)}
                    className="min-h-10 w-full rounded-sm border border-[#E2E8F0] bg-white px-2 text-xs font-semibold text-[#0F172A]"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <p className="tabular-nums mt-2 text-sm font-bold text-[#0F172A]">
                  {sc.alignmentScore}% match
                </p>
                <p className="tabular-nums text-[11px] text-[#475569]">Gap {sc.gapScore}/100</p>
              </div>
            );
          })}
        </div>

        <div className="divide-y divide-[#E2E8F0] rounded-md border border-[#E2E8F0] bg-white">
          {AUDIT_DIMENSIONS.map((category) => {
            const differs = isDimensionDifferent(category);
            const rowClass =
              highlightDifferences && !differs
                ? 'opacity-45'
                : highlightDifferences && differs
                  ? 'bg-[#1D4ED8]/5'
                  : '';

            return (
              <div key={category} className={`p-3 ${rowClass}`}>
                <p className="text-xs font-semibold text-[#0F172A]">
                  {CLAIM_CATEGORY_LABELS[category]}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {mobileCompanies.map((company, idx) => {
                    const claim = company.claims.find((c) => c.category === category);
                    return (
                      <div key={`${company.id}-${category}-${idx}`}>
                        <VerdictBadge
                          status={claim?.alignment ?? 'insufficient_evidence'}
                          compact
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
