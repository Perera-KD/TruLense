import { useMemo, useState } from 'react';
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

function getSourceTagColorClass(sourceLabel: string): string {
  const normalized = sourceLabel.toLowerCase();
  if (normalized.includes('pricing') || normalized.includes('sla')) {
    return 'border-[#1D4ED8]/30 bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#1D4ED8]';
  }
  if (normalized.includes('homepage') || normalized.includes('hero')) {
    return 'border-[#0D9488]/35 bg-[#F0FDFA] text-[#0F766E] hover:border-[#0D9488]';
  }
  if (normalized.includes('faq')) {
    return 'border-[#D97706]/35 bg-[#FFFBEB] text-[#B45309] hover:border-[#D97706]';
  }
  if (normalized.includes('terms')) {
    return 'border-[#7C3AED]/30 bg-[#F5F3FF] text-[#6D28D9] hover:border-[#7C3AED]';
  }
  return 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#1D4ED8] hover:text-[#0F172A]';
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
  const [isExtractorModalOpen, setIsExtractorModalOpen] = useState(false);
  const [focusedClaimId, setFocusedClaimId] = useState<string | null>(null);
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | null>(null);
  const [auditSnapshot, setAuditSnapshot] = useState<SelfAuditSnapshotKey>('after');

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

  const handleSelectCategory = (category: 'all' | ClaimCategory) => {
    setSelectedCategory(category);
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
    setFocusedEvidenceId(null);
    setIsDrawerOpen(true);
  };

  const openClaimDrawer = (claimId: string) => {
    setFocusedEvidenceId(null);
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

        {/* Executive Summary */}
        <div className="mt-5 rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-5 sm:p-6 text-xs text-[#0F172A]">
          {dataSource === 'api' ? (
            analysisState?.status === 'loading' ? (
              <p className="text-xs font-medium text-[#475569]">Loading executive summary...</p>
            ) : analysisState?.status === 'error' ? (
              <div>
                <p className="font-semibold tracking-wide text-[#B91C1C] uppercase">
                  AI Analysis Unavailable
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  {analysisState.error ??
                    'Summary could not be retrieved. Scores and evidence remain available below.'}
                </p>
              </div>
            ) : analysisState?.data?.status === 'available' && analysisState.data.analysis ? (
              <div data-testid="live-ai-analysis" className="space-y-4">
                <div>
                  <p className="font-semibold tracking-wide text-[#1D4ED8] uppercase">
                    Executive Summary
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#475569]">
                    Summary of {displayCompany.claims.length} audited claims and{' '}
                    {displayEvidenceRecords.length} community records.
                  </p>
                </div>

                <p className="text-sm leading-relaxed break-words text-[#0F172A]">
                  {analysisState.data.analysis.summaryNote}
                </p>

                <div className="grid gap-8 pt-1 sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-[#0D9488]">Key strengths</p>
                    {analysisState.data.analysis.positiveThemes.length > 0 ? (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 break-words text-[#0F172A]">
                        {analysisState.data.analysis.positiveThemes.slice(0, 3).map((theme) => (
                          <li key={theme}>{theme}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-[#475569]">No verified strengths identified yet.</p>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-[#DC2626]">Friction points</p>
                    {analysisState.data.analysis.negativeThemes.length > 0 ? (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 break-words text-[#0F172A]">
                        {analysisState.data.analysis.negativeThemes.slice(0, 3).map((theme) => (
                          <li key={theme}>{theme}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-[#475569]">No verified friction points identified yet.</p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <p className="font-semibold tracking-wide text-[#475569] uppercase">
                  Executive Summary Unavailable
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  {analysisState?.data?.reason ??
                    'Summary is currently unavailable for this company.'}
                </p>
              </div>
            )
          ) : (
            <div className="space-y-2">
              <div>
                <p className="font-semibold tracking-wide text-[#1D4ED8] uppercase">
                  Executive Summary
                </p>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  Summary of {displayCompany.claims.length} audited claims and{' '}
                  {displayEvidenceRecords.length} community records.
                </p>
              </div>
              <p className="text-sm leading-relaxed break-words text-[#0F172A]">
                {company.aiSummaryNote}
              </p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#475569]">Source references:</span>
              {Array.from(new Map(company.claims.map((c) => [c.sourceLabel, c])).values()).map(
                (claim) => (
                  <button
                    key={claim.id}
                    type="button"
                    onClick={() => openClaimDrawer(claim.id)}
                    className={`rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${getSourceTagColorClass(claim.sourceLabel)}`}
                  >
                    {claim.sourceLabel}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsExtractorModalOpen(true)}
              className="rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
            >
              Analyze custom terms / SLA
            </button>
          </div>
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

      {/* LAYER 2: 2x2 Grid of Company Promise vs. Customer Reality Cards */}
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-4 shadow-[0_1px_3px_0_rgba(15,23,42,0.04)] lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">
              Company Promise vs. Customer Reality ({filteredClaims.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Scan every evaluated dimension below. Click any source chip to inspect supporting quotes.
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
                  className={`tl-spring-btn min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold ${active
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
          <div
            data-testid="promise-reality-grid"
            className="grid gap-4 md:grid-cols-2"
          >
            {filteredClaims.map((claim) => (
              <GapMeter
                key={claim.id}
                claim={claim}
                relatedEvidence={evidenceRecords.filter((e) => e.category === claim.category)}
                onInspectEvidence={openClaimDrawer}
              />
            ))}
          </div>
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

      <ClaimExtractorPanel
        isOpen={isExtractorModalOpen}
        onClose={() => setIsExtractorModalOpen(false)}
        company={displayCompany}
        dataSource={dataSource}
      />

      <SourceDrawer
        isOpen={isDrawerOpen}
        company={displayCompany}
        score={score}
        evidenceRecords={displayEvidenceRecords}
        focusedClaimId={focusedClaimId}
        focusedEvidenceId={focusedEvidenceId}
        auditSnapshot={auditSnapshot}
        onSelectClaim={setFocusedClaimId}
        onSelectEvidence={setFocusedEvidenceId}
        onClose={() => setIsDrawerOpen(false)}
      />
    </section>
  );
}
