import type { AlignmentStatus } from '../types/trulense';
import { VERDICT_META } from '../styles/tokens';
import {
  ShapeAlertCircleIcon,
  ShapeAlertTriangleIcon,
  ShapeCheckIcon,
  ShapeHelpCircleIcon,
} from './icons/ShapeIcons';

interface VerdictBadgeProps {
  status: AlignmentStatus;
  compact?: boolean;
}

const VERDICT_ICONS = {
  fulfilled: ShapeCheckIcon,
  partial: ShapeAlertTriangleIcon,
  contradicted: ShapeAlertCircleIcon,
  insufficient_evidence: ShapeHelpCircleIcon,
} as const;

export function VerdictBadge({ status, compact = false }: VerdictBadgeProps) {
  const meta = VERDICT_META[status];
  const Icon = VERDICT_ICONS[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
