import { useMemo, useRef, useState } from 'react';
import type { SelfAuditSnapshotKey } from '../../shared/domain/selfAuditTypes.ts';
import {
  buildTruLenseDemoCompany,
  buildTruLenseEvidenceRecords,
  TRULENSE_COMPANY_ID,
} from '../../shared/data/trulenseSelfAudit.ts';
import type { DataSourceMode } from '../services/companyService';
import type {
  AlignmentStatus,
  ClaimCategory,
  CompanyAnalysisResponse,
  CompanyScoreResponse,
  DemoCompany,
  EvidenceRecord,
} from '../types/trulense';
import {
  formatEvidenceTypeLabel,
  formatProvenanceLabel,
  selectStrongestEvidence,
} from '../../shared/domain/evidenceTrustRanker.ts';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';
import { calculatePromiseGapScore } from '../utils/scoreCalculator';
import { CLAIM_CATEGORY_LABELS, UI_BUTTON_PRIMARY, UI_BUTTON_SECONDARY } from '../styles/tokens';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { EvidenceChip } from './EvidenceChip';
import { GapMeter } from './GapMeter';
import {
  ShapeAlertTriangleIcon,
  ShapeChevronLeftIcon,
  ShapeChevronRightIcon,
  ShapeCompareIcon,
  ShapeHelpCircleIcon,
} from './icons/ShapeIcons';
import { SourceDrawer } from './SourceDrawer';
import { ClaimExtractorPanel } from './ClaimExtractorPanel';
import { TruLenseSelfAuditPanel } from './TruLenseSelfAuditPanel';
import { VerdictBadge } from './VerdictBadge';

export interface CompanyAnalysisState {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  data: CompanyAnalysisResponse | null;
  error?: string;
}

interface CompanyProfileScreenProps {
  company: DemoCompany;
  evidenceRecords: EvidenceRecord[];
  isLoading: boolean;
  dataSource?: DataSourceMode;
  apiScore?: CompanyScoreResponse | null;
  analysisState?: CompanyAnalysisState;
  evidenceError?: string | null;
  onOpenCompare: () => void;
  onOpenSubmissionModal: () => void;
}

function getDatasetBadgeLabel(dataSource: DataSourceMode, isDemoData: boolean): string {
  if (dataSource === 'api') {
    return isDemoData ? 'API-backed (seeded demo)' : 'API-backed data';
  }
  if (dataSource === 'demo-fallback') {
    return 'Demo fallback';
  }
  return 'Demo dataset';
}

function getOverallVerdictStatus(gapScore: number): AlignmentStatus {
  if (gapScore < 25) return 'fulfilled';
  if (gapScore < 65) return 'partial';
  return 'contradicted';
}

export function CompanyProfileScreen({
  company,
  evidenceRecords,
  isLoading,
  dataSource = 'demo',
  apiScore,
  analysisState,
  evidenceError,
  onOpenCompare,
  onOpenSubmissionModal,
}: CompanyProfileScreenProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ClaimCategory>('all');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [focusedClaimId, setFocusedClaimId] = useState<string | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [auditSnapshot, setAuditSnapshot] = useState<SelfAuditSnapshotKey>('after');
  const carouselRef = useRef<HTMLDivElement>(null);

  const isTruLenseSelfAudit = company.id === TRULENSE_COMPANY_ID;

  const displayCompany = useMemo(() => {
    if (!isTruLenseSelfAudit) return company;
    if (auditSnapshot === 'after') return company;
    return buildTruLenseDemoCompany('before');
  }, [auditSnapshot, company, isTruLenseSelfAudit]);

  const displayEvidenceRecords = useMemo(() => {
    if (isTruLenseSelfAudit && auditSnapshot === 'before') {
      return buildTruLenseEvidenceRecords('before');
    }
    return evidenceRecords;
  }, [auditSnapshot, evidenceRecords, isTruLenseSelfAudit]);

  const score = useMemo(
    () =>
      dataSource === 'api' && apiScore && !(isTruLenseSelfAudit && auditSnapshot === 'before')
        ? apiScore.score
        : calculatePromiseGapScore(displayCompany.claims, displayCompany.evidenceSampleSize),
    [
      apiScore,
      auditSnapshot,
      dataSource,
      displayCompany.claims,
      displayCompany.evidenceSampleSize,
      isTruLenseSelfAudit,
    ],
  );

  const availableCategories = useMemo(() => {
    const cats = new Set(displayCompany.claims.map((c) => c.category));
    return ['all', ...Array.from(cats)] as Array<'all' | ClaimCategory>;
  }, [displayCompany.claims]);

  const effectiveCategory = availableCategories.includes(selectedCategory)
    ? selectedCategory
    : 'all';

  const filteredClaims = useMemo(() => {
    if (effectiveCategory === 'all') return displayCompany.claims;
    return displayCompany.claims.filter((c) => c.category === effectiveCategory);
  }, [displayCompany.claims, effectiveCategory]);

  const safeSlideIndex = Math.min(activeSlideIndex, Math.max(filteredClaims.length - 1, 0));

  const scrollToSlide = (index: number) => {
    const maxIndex = Math.max(filteredClaims.length - 1, 0);
    const clamped = Math.max(0, Math.min(index, maxIndex));
    setActiveSlideIndex(clamped);

    const track = carouselRef.current;
    if (!track || typeof track.scrollTo !== 'function') return;
    const targetEl = track.children[clamped] as HTMLElement | undefined;
    if (targetEl) {
      track.scrollTo({ left: targetEl.offsetLeft, behavior: 'smooth' });
    }
  };

  const handleCarouselScroll = () => {
    const track = carouselRef.current;
    if (!track || track.children.length === 0) return;

    const scrollLeft = track.scrollLeft;
    let closestIndex = 0;
    let smallestDistance = Infinity;

    for (let i = 0; i < track.children.length; i += 1) {
      const child = track.children[i] as HTMLElement;
      const distance = Math.abs(child.offsetLeft - scrollLeft);
      if (distance < smallestDistance) {
        smallestDistance = distance;
        closestIndex = i;
      }
    }

    if (closestIndex !== activeSlideIndex) {
      setActiveSlideIndex(closestIndex);
    }
  };

  const handleSelectCategory = (category: 'all' | ClaimCategory) => {
    setSelectedCategory(category);
    setActiveSlideIndex(0);
    const track = carouselRef.current;
    if (track && typeof track.scrollTo === 'function') {
      track.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  const topPositive = useMemo(
    () =>
      selectStrongestEvidence(displayEvidenceRecords, 'positive', {
        allowDemoSample: displayCompany.isDemoData,
      }),
    [displayCompany.isDemoData, displayEvidenceRecords],
  );
  const topNegative = useMemo(
    () =>
      selectStrongestEvidence(displayEvidenceRecords, 'negative', {
        allowDemoSample: displayCompany.isDemoData,
      }),
    [displayCompany.isDemoData, displayEvidenceRecords],
  );

  const overallStatus = getOverallVerdictStatus(score.gapScore);
  const isLowConfidence = score.confidenceLevel === 'Low';

  const openOverallDrawer = () => {
    setFocusedClaimId(null);
    setIsDrawerOpen(true);
  };

  const openClaimDrawer = (claimId: string) => {
    setFocusedClaimId(claimId);
    setIsDrawerOpen(true);
  };

  if (isLoading) {
    return (
      <section
        aria-label="Loading company audit"
        className="mx-auto max-w-[1440px] space-y-6 px-4 py-8 sm:px-6"
      >
        <div className="h-44 animate-pulse rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-6">
          <div className="h-4 w-44 rounded-sm bg-[#E2E8F0]" />
          <div className="mt-4 h-8 w-72 rounded-sm bg-[#E2E8F0]" />
          <div className="mt-5 h-3 w-full rounded-sm bg-[#E2E8F0]" />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="h-32 animate-pulse rounded-md border border-[#E2E8F0] bg-[#F4F6F9]" />
          <div className="h-32 animate-pulse rounded-md border border-[#E2E8F0] bg-[#F4F6F9]" />
        </div>
        <div className="h-52 animate-pulse rounded-md border border-[#E2E8F0] bg-[#F4F6F9]" />
      </section>
    );
  }

  return (
    <section
      aria-label={`Company profile for ${company.name}`}
      className="animate-tl-screen mx-auto max-w-[1440px] space-y-8 px-4 py-8 pb-24 sm:px-6 md:pb-12"
    >
      {/* LAYER 1: Header Summary Band (Generous Whitespace & Clear Typographic Scale) */}
      <div className="rounded-md border border-[#E2E8F0] bg-white p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#475569] uppercase">
              <span className="text-[#1D4ED8]">{displayCompany.industry}</span>
              <span aria-hidden="true">·</span>
              <span>{displayCompany.lastUpdatedLabel}</span>
              <span
                data-testid="company-dataset-badge"
                className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium normal-case text-slate-600"
              >
                {getDatasetBadgeLabel(dataSource, displayCompany.isDemoData)}
              </span>
            </div>
            <h1 className="font-story mt-2 text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
              {displayCompany.name}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">{displayCompany.tagline}</p>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-4 md:items-end">
            <VerdictBadge status={overallStatus} />
            <p
              data-testid="promise-gap-verdict"
              className="tabular-nums mt-1 text-2xl font-bold text-[#0F172A]"
            >
              Matches {score.alignmentScore}% of claims
            </p>
            <p className="tabular-nums text-xs text-[#475569]">
              Gap Score: <span data-testid="promise-gap-score-value">{score.gapScore}</span>/100 ·{' '}
              {score.gradeLabel}
            </p>
          </div>
        </div>

        {/* Categorical Confidence Pill + "Why this score?" */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E8F0] pt-4">
          <div className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F4F6F9] px-3 py-1.5">
            <ConfidenceIndicator
              level={score.confidenceLevel}
              sampleSize={displayCompany.evidenceSampleSize}
            />
          </div>

          <button
            type="button"
            onClick={openOverallDrawer}
            className="tl-spring-btn inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-[#F4F6F9]"
          >
            <ShapeHelpCircleIcon className="h-4 w-4" />
            <span>Why this score?</span>
          </button>
        </div>

        {isLowConfidence && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 border-l-2 border-[#D97706] bg-[#F4F6F9] px-4 py-3 text-xs text-[#0F172A]"
          >
            <ShapeAlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <span>
              <strong>Insufficient Sample:</strong> Fewer than 50 reports or unverified claims limit
              this assessment.
            </span>
          </div>
        )}

        {/* Structured Evidence Synthesis / AI Analysis */}
        <div className="mt-5 rounded-md border-l-2 border-[#1D4ED8] bg-[#F4F6F9] p-4 text-xs text-[#0F172A]">
          {dataSource === 'api' ? (
            analysisState?.status === 'loading' ? (
              <p className="text-xs font-medium text-[#475569]">Loading AI evidence analysis...</p>
            ) : analysisState?.status === 'error' ? (
              <div>
                <p className="font-semibold tracking-wide text-[#B91C1C] uppercase">
                  AI Analysis Unavailable
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  {analysisState.error ??
                    'AI analysis could not be retrieved. Deterministic scores and evidence remain available.'}
                </p>
              </div>
            ) : analysisState?.data?.status === 'available' && analysisState.data.analysis ? (
              <div data-testid="live-ai-analysis">
                <p className="font-semibold tracking-wide text-[#1D4ED8] uppercase">
                  Structured Evidence Analysis ({analysisState.data.analysis.provider})
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">
                  {analysisState.data.analysis.summaryNote}
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[#0F766E]">Positive patterns</p>
                    {analysisState.data.analysis.positiveThemes.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#0F172A]">
                        {analysisState.data.analysis.positiveThemes.map((theme) => (
                          <li key={theme}>{theme}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[#475569]">None identified.</p>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-[#B91C1C]">Negative patterns</p>
                    {analysisState.data.analysis.negativeThemes.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#0F172A]">
                        {analysisState.data.analysis.negativeThemes.map((theme) => (
                          <li key={theme}>{theme}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[#475569]">None identified.</p>
                    )}
                  </div>
                </div>

                {analysisState.data.analysis.claimAssessments.length > 0 && (
                  <p className="mt-2.5 text-xs text-[#475569]">
                    Evidence-linked themes:{' '}
                    {analysisState.data.analysis.claimAssessments.length} audited claim dimensions
                    mapped to {analysisState.data.evidenceCount} evidence records.
                  </p>
                )}

                {analysisState.data.analysis.uncertaintyNotes.length > 0 && (
                  <p className="mt-2 text-xs text-[#475569]">
                    <strong>Uncertainty &amp; limitations:</strong>{' '}
                    {analysisState.data.analysis.uncertaintyNotes.join(' ')}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <p className="font-semibold tracking-wide text-[#475569] uppercase">
                  AI Analysis {analysisState?.data?.status === 'empty' ? 'Empty' : 'Unavailable'}
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  {analysisState?.data?.reason ??
                    'AI analysis is currently unavailable for this company.'}
                </p>
              </div>
            )
          ) : (
            <>
              <p className="font-semibold tracking-wide text-[#1D4ED8] uppercase">
                Structured Evidence Synthesis (Demo Preview)
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">{company.aiSummaryNote}</p>
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#475569]">Sources cited:</span>
            {company.claims.slice(0, 3).map((claim) => (
              <EvidenceChip
                key={claim.id}
                variant="citation"
                label={claim.sourceLabel}
                onClick={() => openClaimDrawer(claim.id)}
              />
            ))}
          </div>

          <ClaimExtractorPanel company={displayCompany} dataSource={dataSource} />
        </div>
      </div>

      {isTruLenseSelfAudit && (
        <TruLenseSelfAuditPanel
          activeSnapshot={auditSnapshot}
          onSelectSnapshot={setAuditSnapshot}
          onInspectClaim={openClaimDrawer}
        />
      )}

      {evidenceError && (
        <div
          role="alert"
          className="rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]"
        >
          Live evidence could not be loaded from the API ({evidenceError}). Demo evidence was not
          substituted.
        </div>
      )}

      {/* Balanced Counter-View (Mineral Mist band + peek on mobile) */}
      <div className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-5 sm:p-6">
        <p className="mb-4 text-xs font-semibold tracking-wider text-[#475569] uppercase">
          Balanced Customer Perspectives
        </p>
        <div className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-1 md:grid md:grid-cols-2 md:overflow-visible md:pb-0">
          <div className="w-[84%] shrink-0 snap-start rounded-md border border-[#E2E8F0] bg-white p-5 md:w-auto">
            <div className="flex items-center justify-between gap-2">
              <EvidenceChip variant="positive" label="Strongest positive" />
              {topPositive && <EvidenceChip variant={topPositive.record.verificationStatus} />}
            </div>
            {topPositive ? (
              <>
                <p className="mt-3 text-sm font-semibold text-[#0F172A]">
                  {topPositive.record.title}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                  &ldquo;{topPositive.record.description}&rdquo;
                </p>
                <p className="mt-2 text-[11px] font-medium text-[#0F766E]">
                  {topPositive.trustReason}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#475569]">
                  <span>{CLAIM_CATEGORY_LABELS[topPositive.record.category]}</span>
                  <span>·</span>
                  <span>{formatEvidenceTypeLabel(topPositive.record.evidenceType)}</span>
                  <span>·</span>
                  <span>{formatProvenanceLabel(topPositive.record.provenance)}</span>
                  <span>·</span>
                  <span>{topPositive.record.publishedOrSubmittedAt}</span>
                </div>
                {(() => {
                  const safeUrl = topPositive.record.sourceUrl
                    ? sanitizeExternalUrl(topPositive.record.sourceUrl)
                    : null;
                  return safeUrl ? (
                    <p className="mt-1 text-[11px]">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#1D4ED8] underline"
                      >
                        External source ↗
                      </a>
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#475569]">
                      No external source URL provided
                    </p>
                  );
                })()}
              </>
            ) : (
              <p className="mt-3 text-xs text-[#475569]">
                No verified positive reports recorded yet.
              </p>
            )}
          </div>

          <div className="w-[84%] shrink-0 snap-start rounded-md border border-[#E2E8F0] bg-white p-5 md:w-auto">
            <div className="flex items-center justify-between gap-2">
              <EvidenceChip variant="negative" label="Strongest negative" />
              {topNegative && <EvidenceChip variant={topNegative.record.verificationStatus} />}
            </div>
            {topNegative ? (
              <>
                <p className="mt-3 text-sm font-semibold text-[#0F172A]">
                  {topNegative.record.title}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                  &ldquo;{topNegative.record.description}&rdquo;
                </p>
                <p className="mt-2 text-[11px] font-medium text-[#B91C1C]">
                  {topNegative.trustReason}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#475569]">
                  <span>{CLAIM_CATEGORY_LABELS[topNegative.record.category]}</span>
                  <span>·</span>
                  <span>{formatEvidenceTypeLabel(topNegative.record.evidenceType)}</span>
                  <span>·</span>
                  <span>{formatProvenanceLabel(topNegative.record.provenance)}</span>
                  <span>·</span>
                  <span>{topNegative.record.publishedOrSubmittedAt}</span>
                </div>
                {(() => {
                  const safeUrl = topNegative.record.sourceUrl
                    ? sanitizeExternalUrl(topNegative.record.sourceUrl)
                    : null;
                  return safeUrl ? (
                    <p className="mt-1 text-[11px]">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#1D4ED8] underline"
                      >
                        External source ↗
                      </a>
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#475569]">
                      No external source URL provided
                    </p>
                  );
                })()}
              </>
            ) : (
              <p className="mt-3 text-xs text-[#475569]">
                No verified negative reports recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* LAYER 2: Horizontal Carousel of Elevated Promise vs Reality Cards */}
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-4 shadow-[0_1px_3px_0_rgba(15,23,42,0.04)] lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">
              Company Promise vs. Customer Reality ({filteredClaims.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Swipe or use the arrows to compare dimensions. Click any source chip to inspect quotes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter claims by category">
            {availableCategories.map((category) => {
              const active = effectiveCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => handleSelectCategory(category)}
                  className={`tl-spring-btn min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                      : 'border-slate-200 bg-slate-50/70 text-[#475569] hover:border-[#1D4ED8] hover:bg-white hover:text-[#0F172A]'
                  }`}
                >
                  {CLAIM_CATEGORY_LABELS[category]}
                </button>
              );
            })}
          </div>
        </div>

        {filteredClaims.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-[#475569]">
            <p>No claims evaluated for this dimension yet.</p>
            <button
              type="button"
              onClick={onOpenSubmissionModal}
              className="mt-3 min-h-11 font-semibold text-[#1D4ED8] underline underline-offset-2"
            >
              Submit a claim or experience
            </button>
          </div>
        ) : (
          <>
            <div className="relative">
              {filteredClaims.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => scrollToSlide(safeSlideIndex - 1)}
                    disabled={safeSlideIndex === 0}
                    aria-label="Previous dimension card"
                    className="tl-spring-btn absolute top-1/2 left-2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-[#0F172A] shadow-[0_6px_18px_rgba(15,23,42,0.16)] backdrop-blur-xs hover:border-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white disabled:pointer-events-none disabled:opacity-0 sm:-left-3"
                  >
                    <ShapeChevronLeftIcon className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSlide(safeSlideIndex + 1)}
                    disabled={safeSlideIndex >= filteredClaims.length - 1}
                    aria-label="Next dimension card"
                    className="tl-spring-btn absolute top-1/2 right-2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-[#0F172A] shadow-[0_6px_18px_rgba(15,23,42,0.16)] backdrop-blur-xs hover:border-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white disabled:pointer-events-none disabled:opacity-0 sm:-right-3"
                  >
                    <ShapeChevronRightIcon className="h-5 w-5" />
                  </button>
                </>
              )}

              <div
                ref={carouselRef}
                onScroll={handleCarouselScroll}
                role="region"
                aria-roledescription="carousel"
                aria-label="Company Promise vs. Customer Reality cards"
                className="tl-carousel-track flex snap-x snap-mandatory gap-4 overflow-x-auto py-2 pr-4"
              >
                {filteredClaims.map((claim, index) => {
                  const isPrimaryVisible =
                    index === safeSlideIndex || index === safeSlideIndex + 1;
                  const widthClass =
                    filteredClaims.length === 1
                      ? 'w-full shrink-0 snap-start'
                      : 'w-[84%] shrink-0 snap-start md:w-[42.5%]';

                  return (
                    <div
                      key={claim.id}
                      className={`${widthClass} transition-all duration-300 ease-out ${
                        isPrimaryVisible
                          ? 'opacity-100 scale-100'
                          : 'opacity-80 scale-[0.98] hover:opacity-100'
                      }`}
                    >
                      <GapMeter
                        claim={claim}
                        relatedEvidence={evidenceRecords.filter((e) => e.category === claim.category)}
                        onInspectEvidence={openClaimDrawer}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {filteredClaims.length > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSlide(safeSlideIndex - 1)}
                  disabled={safeSlideIndex === 0}
                  className="tl-spring-btn inline-flex min-h-9 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0F172A] shadow-xs hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShapeChevronLeftIcon className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>

                <div
                  className="flex items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 shadow-xs"
                  role="tablist"
                  aria-label="Dimension card pagination"
                >
                  {filteredClaims.map((claim, index) => {
                    const active = index === safeSlideIndex;
                    return (
                      <button
                        key={claim.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`View ${CLAIM_CATEGORY_LABELS[claim.category]}`}
                        onClick={() => scrollToSlide(index)}
                        className={`h-2.5 rounded-full transition-all duration-300 ease-out ${
                          active
                            ? 'w-7 bg-[#1D4ED8]'
                            : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                        }`}
                      />
                    );
                  })}
                  <span className="tabular-nums ml-1.5 border-l border-slate-200 pl-2 text-[11px] font-semibold text-[#475569]">
                    {safeSlideIndex + 1}/{filteredClaims.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => scrollToSlide(safeSlideIndex + 1)}
                  disabled={safeSlideIndex >= filteredClaims.length - 1}
                  className="tl-spring-btn inline-flex min-h-9 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0F172A] shadow-xs hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Next</span>
                  <ShapeChevronRightIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* PEAK-END RULE: Verified Verdict & Actionable Next Step */}
      <div className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#475569] uppercase">
              Verified Verdict &amp; Actionable Next Step
            </p>
            <p className="mt-1.5 text-base font-semibold text-[#0F172A]">
              {company.name} matches {score.alignmentScore}% of audited promises (
              {score.evaluatedClaimsCount} dimensions evaluated).
            </p>
            <p className="mt-1 text-xs text-[#475569]">
              Review any Caution or Verified Gap clauses above before committing, or compare
              side-by-side against an alternative.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={onOpenCompare} className={UI_BUTTON_PRIMARY}>
              <ShapeCompareIcon className="h-[18px] w-[18px] shrink-0" />
              <span>Compare alternatives</span>
            </button>
            <button type="button" onClick={onOpenSubmissionModal} className={UI_BUTTON_SECONDARY}>
              Add evidence
            </button>
          </div>
        </div>
      </div>

      <SourceDrawer
        isOpen={isDrawerOpen}
        company={displayCompany}
        score={score}
        evidenceRecords={displayEvidenceRecords}
        focusedClaimId={focusedClaimId}
        auditSnapshot={auditSnapshot}
        onSelectClaim={setFocusedClaimId}
        onClose={() => setIsDrawerOpen(false)}
      />
    </section>
  );
}
