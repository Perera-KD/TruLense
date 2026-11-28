import { useMemo, useState } from 'react';
import type { AlignmentStatus, DemoCompany } from '../types/trulense';
import { calculatePromiseGapScore } from '../utils/scoreCalculator';
import { UI_BUTTON_PRIMARY } from '../styles/tokens';
import { ShapeSearchIcon } from './icons/ShapeIcons';
import { VerdictBadge } from './VerdictBadge';

interface HomeSearchScreenProps {
  companies: DemoCompany[];
  onSelectCompany: (companyId: string) => void;
  onOpenCompare: () => void;
  onOpenSubmissionModal: () => void;
}

function getOverallStatus(gapScore: number): AlignmentStatus {
  if (gapScore < 25) return 'fulfilled';
  if (gapScore < 65) return 'partial';
  return 'contradicted';
}

export function HomeSearchScreen({
  companies,
  onSelectCompany,
  onOpenCompare,
  onOpenSubmissionModal,
}: HomeSearchScreenProps) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const filteredCompanies = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmed) ||
        c.industry.toLowerCase().includes(trimmed) ||
        c.tagline.toLowerCase().includes(trimmed),
    );
  }, [companies, query]);

  // Display 5 results per page initially; "Show 3 more" reveals all 8 smoothly
  const visibleCompanies =
    !query.trim() && !showAll && filteredCompanies.length > 5
      ? filteredCompanies.slice(0, 5)
      : filteredCompanies;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (filteredCompanies.length > 0) {
      onSelectCompany(filteredCompanies[0].id);
    }
  };

  return (
    <section className="animate-tl-screen mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          <h1 className="font-story text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Check whether a company keeps its promises.
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Structured comparison of advertised claims, policy terms, and reported customer
            experiences.
          </p>

          {/* Primary action: Search */}
          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="home-search-input" className="sr-only">
              Search companies
            </label>
            <div className="relative flex-1 min-w-0">
              <ShapeSearchIcon className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#475569]" />
              <input
                id="home-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a brand or claim..."
                className="min-h-12 w-full text-ellipsis rounded-[50px] border border-[#E2E8F0] bg-white pr-4 pl-11 text-sm text-[#0F172A] placeholder:text-[#475569] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <button type="submit" className={`${UI_BUTTON_PRIMARY} shrink-0`}>
              <ShapeSearchIcon className="h-[18px] w-[18px] shrink-0" />
              <span>Check company</span>
            </button>
          </form>

          {/* Plain-language limitation & date-scope note */}
          <p className="mt-2.5 text-xs text-[#475569]">
            Scope note: Demo dataset covering {companies.length} sample companies (snapshot Nov
            2026). Results summarize structured sample records and do not represent live web
            scraping.
          </p>
        </div>

        {/* Results list */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
              {query.trim() ? `Matches (${filteredCompanies.length})` : 'Available company audits'}
            </h2>
            <button
              type="button"
              onClick={onOpenCompare}
              className="min-h-11 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              Compare companies
            </button>
          </div>

          {filteredCompanies.length === 0 ? (
            <div className="mt-3 rounded-md border border-dashed border-[#E2E8F0] bg-[#F4F6F9] p-6 text-sm text-[#475569]">
              <p className="font-semibold text-[#0F172A]">
                No company matches &ldquo;{query.trim()}&rdquo;.
              </p>
              <p className="mt-1 text-xs">
                This preview includes {companies.length} sample companies. Clear your search or
                submit a report to request coverage.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="min-h-11 text-xs font-semibold text-[#1D4ED8] underline underline-offset-2"
                >
                  Clear search
                </button>
                <button
                  type="button"
                  onClick={onOpenSubmissionModal}
                  className="min-h-11 text-xs font-semibold text-[#0F172A] underline underline-offset-2"
                >
                  Submit evidence
                </button>
              </div>
            </div>
          ) : (
            <>
              <ul className="mt-2 divide-y divide-[#E2E8F0] rounded-md border border-[#E2E8F0] bg-white">
                {visibleCompanies.map((company) => {
                  const score = calculatePromiseGapScore(company.claims, company.evidenceSampleSize);
                  const overallStatus = getOverallStatus(score.gapScore);
                  return (
                    <li key={company.id}>
                      <button
                        type="button"
                        onClick={() => onSelectCompany(company.id)}
                        className="tl-spring-btn flex min-h-14 w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[#F4F6F9]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0F172A]">
                            {company.name}
                          </p>
                          <p className="tabular-nums truncate text-xs text-[#475569]">
                            {company.industry} · {company.evidenceSampleSize.toLocaleString()} reports
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <VerdictBadge status={overallStatus} compact />
                          <span className="tabular-nums text-sm font-bold text-[#0F172A]">
                            {score.alignmentScore}%
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!query.trim() && filteredCompanies.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="tl-spring-btn mt-3 min-h-10 text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  {showAll
                    ? 'Show less'
                    : `Show ${filteredCompanies.length - 5} more (Show all ${filteredCompanies.length})`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
