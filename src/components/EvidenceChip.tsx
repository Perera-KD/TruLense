import type { VerificationStatus } from '../types/trulense';
import {
  ShapeCheckIcon,
  ShapeDocumentIcon,
  ShapeThumbsDownIcon,
  ShapeThumbsUpIcon,
} from './icons/ShapeIcons';

interface EvidenceChipProps {
  variant: 'positive' | 'negative' | 'neutral' | VerificationStatus | 'citation';
  label?: string;
  onClick?: () => void;
}

export function EvidenceChip({ variant, label, onClick }: EvidenceChipProps) {
  if (variant === 'citation') {
    const cleanLabel = (label ?? 'Named citation').replace(/\s*\(Demo\)$/i, '');
    const content = (
      <>
        <ShapeDocumentIcon className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
        <span className="truncate">{cleanLabel}</span>
      </>
    );

    if (onClick) {
      return (
        <button
          type="button"
          onClick={onClick}
          className="tl-spring-btn inline-flex min-h-7 max-w-full items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-white"
        >
          {content}
        </button>
      );
    }

    return (
      <span className="inline-flex max-w-full items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-[#475569]">
        {content}
      </span>
    );
  }

  if (variant === 'positive') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-[#0D9488]/35 bg-[#0D9488]/10 px-2 py-0.5 text-xs font-semibold text-[#0F766E]">
        <ShapeThumbsUpIcon className="h-3.5 w-3.5" />
        <span>{label ?? 'Positive'}</span>
      </span>
    );
  }

  if (variant === 'negative') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-[#DC2626]/35 bg-[#DC2626]/10 px-2 py-0.5 text-xs font-semibold text-[#B91C1C]">
        <ShapeThumbsDownIcon className="h-3.5 w-3.5" />
        <span>{label ?? 'Negative'}</span>
      </span>
    );
  }

  if (variant === 'verified' || variant === 'demo_sample') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-[#0F172A]">
        <ShapeCheckIcon className="h-3.5 w-3.5 text-[#0D9488]" />
        <span>{label ?? (variant === 'demo_sample' ? 'Demo sample' : 'Verified source')}</span>
      </span>
    );
  }

  if (variant === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-[#DC2626]/35 bg-[#DC2626]/10 px-2 py-0.5 text-xs font-medium text-[#B91C1C]">
        <ShapeThumbsDownIcon className="h-3.5 w-3.5" />
        <span>{label ?? 'Rejected'}</span>
      </span>
    );
  }

  if (variant === 'pending' || variant === 'pending_review') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-0.5 text-xs font-medium text-[#B45309]">
        <ShapeDocumentIcon className="h-3.5 w-3.5" />
        <span>{label ?? 'Pending review'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-0.5 text-xs font-medium text-[#B45309]">
      <ShapeDocumentIcon className="h-3.5 w-3.5" />
      <span>{label ?? 'Unverified submission'}</span>
    </span>
  );
}
