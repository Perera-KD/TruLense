import type { DeterministicScoreResult } from '../types/trulense';
import { CONFIDENCE_BAND_META } from '../styles/tokens';

interface ConfidenceIndicatorProps {
  level: DeterministicScoreResult['confidenceLevel'];
  sampleSize: number;
}

export function ConfidenceIndicator({ level, sampleSize }: ConfidenceIndicatorProps) {
  const meta = CONFIDENCE_BAND_META[level];

  return (
    <div className="inline-flex items-center gap-2 text-xs">
      <span className="inline-flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className={`w-1 rounded-xs ${
              bar === 1 ? 'h-2' : bar === 2 ? 'h-3' : 'h-3.5'
            } ${bar <= meta.bars ? meta.barClass : 'bg-[#E2E8F0]'}`}
          />
        ))}
      </span>
      <span className="font-semibold text-[#0F172A]">{meta.bandLabel}</span>
      <span className="tabular-nums text-[#475569]">({sampleSize.toLocaleString()} reports)</span>
    </div>
  );
}
