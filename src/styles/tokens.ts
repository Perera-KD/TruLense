import type {
  AlignmentStatus,
  ClaimCategory,
  DeterministicScoreResult,
} from '../types/trulense';

export const CLAIM_CATEGORY_LABELS: Record<'all' | ClaimCategory, string> = {
  all: 'All dimensions',
  pricing: 'Pricing & billing',
  support: 'Customer support',
  privacy: 'Privacy & data',
  reliability: 'Reliability & delivery',
  cancellation: 'Cancellation & refunds',
};

export const AUDIT_DIMENSIONS: ClaimCategory[] = [
  'pricing',
  'support',
  'privacy',
  'reliability',
  'cancellation',
];

export const VERDICT_META: Record<
  AlignmentStatus,
  {
    label: 'Verified Match' | 'Caution' | 'Verified Gap' | 'Insufficient Sample';
    shortLabel: 'Match' | 'Caution' | 'Gap' | 'Insufficient';
    badgeClass: string;
    barColor: string;
    accentBorder: string;
    description: string;
  }
> = {
  fulfilled: {
    label: 'Verified Match',
    shortLabel: 'Match',
    badgeClass: 'border-[#0D9488]/35 bg-[#0D9488]/10 text-[#0F766E]',
    barColor: 'bg-[#0D9488]',
    accentBorder: 'border-[#0D9488]',
    description: 'Customer evidence aligns with this company promise.',
  },
  partial: {
    label: 'Caution',
    shortLabel: 'Caution',
    badgeClass: 'border-[#D97706]/40 bg-[#D97706]/10 text-[#B45309]',
    barColor: 'bg-[#D97706]',
    accentBorder: 'border-[#D97706]',
    description: 'Fine-print caveats or conditional fulfillment reported.',
  },
  contradicted: {
    label: 'Verified Gap',
    shortLabel: 'Gap',
    badgeClass: 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#B91C1C]',
    barColor: 'bg-[#DC2626]',
    accentBorder: 'border-[#DC2626]',
    description: 'Recurring customer reports contradict this promise.',
  },
  insufficient_evidence: {
    label: 'Insufficient Sample',
    shortLabel: 'Insufficient',
    badgeClass: 'border-[#E2E8F0] bg-[#F4F6F9] text-[#475569]',
    barColor: 'bg-[#475569]',
    accentBorder: 'border-[#E2E8F0]',
    description: 'Sample size is too small to evaluate this dimension.',
  },
};

export const CONFIDENCE_BAND_META: Record<
  DeterministicScoreResult['confidenceLevel'],
  {
    bandLabel: 'High Evidence' | 'Mixed Data' | 'Insufficient Sample';
    bars: number;
    barClass: string;
  }
> = {
  High: {
    bandLabel: 'High Evidence',
    bars: 3,
    barClass: 'bg-[#0D9488]',
  },
  Medium: {
    bandLabel: 'Mixed Data',
    bars: 2,
    barClass: 'bg-[#1D4ED8]',
  },
  Low: {
    bandLabel: 'Insufficient Sample',
    bars: 1,
    barClass: 'bg-[#D97706]',
  },
};

export const UI_BUTTON_PRIMARY =
  'tl-btn-primary inline-flex items-center justify-center leading-none disabled:cursor-not-allowed disabled:opacity-50';

export const UI_BUTTON_SECONDARY =
  'tl-spring-btn inline-flex min-h-11 items-center justify-center rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-[#0F172A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] active:bg-[#F4F6F9] disabled:cursor-not-allowed disabled:opacity-50';
