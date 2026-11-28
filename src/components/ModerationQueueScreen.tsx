import { useCallback, useEffect, useState } from 'react';
import {
  type DataSourceMode,
  fetchPendingModerationQueue,
  submitModerationDecision,
} from '../services/companyService';
import type { EvidenceRecord } from '../types/trulense';
import { CLAIM_CATEGORY_LABELS, UI_BUTTON_PRIMARY, UI_BUTTON_SECONDARY } from '../styles/tokens';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';
import { EvidenceChip } from './EvidenceChip';

interface ModerationQueueScreenProps {
  dataSource: DataSourceMode;
  isModerator: boolean;
  onModerationCompleted?: (updated: EvidenceRecord) => void;
}

export function ModerationQueueScreen({
  dataSource,
  isModerator,
  onModerationCompleted,
}: ModerationQueueScreenProps) {
  const [queue, setQueue] = useState<EvidenceRecord[]>([]);
  const [decidedHistory, setDecidedHistory] = useState<EvidenceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonsById, setReasonsById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (dataSource !== 'api' || !isModerator) {
      setQueue([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const items = await fetchPendingModerationQueue(dataSource);
      setQueue(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
    } finally {
      setIsLoading(false);
    }
  }, [dataSource, isModerator]);

  useEffect(() => {
    if (dataSource !== 'api' || !isModerator) {
      return;
    }
    let active = true;
    void fetchPendingModerationQueue(dataSource)
      .then((items) => {
        if (!active) return;
        setQueue(items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
      });
    return () => {
      active = false;
    };
  }, [dataSource, isModerator]);

  const handleDecision = async (item: EvidenceRecord, action: 'approve' | 'reject') => {
    const reason = (reasonsById[item.id] ?? '').trim();
    if (action === 'reject' && reason.length < 5) {
      setError('Please enter a rejection reason (at least 5 characters) before rejecting.');
      return;
    }

    setBusyId(item.id);
    setError(null);
    try {
      const updated = await submitModerationDecision(
        {
          companyId: item.companyId,
          evidenceId: item.id,
          action,
          reason: reason || undefined,
        },
        dataSource,
      );
      setQueue((prev) => prev.filter((q) => q.id !== item.id));
      setDecidedHistory((prev) => [updated, ...prev]);
      onModerationCompleted?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record moderation decision.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-label="Moderator evidence review queue"
      data-testid="moderation-queue-screen"
      className="animate-tl-screen mx-auto max-w-[1440px] space-y-6 px-4 py-8 sm:px-6"
    >
      <div className="rounded-md border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#1D4ED8] uppercase">
              Human Verification Workflow
            </p>
            <h1 className="font-story mt-1 text-2xl font-bold text-[#0F172A]">
              Moderator Review Queue
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Pending user submissions do not contribute to the Promise Gap Score until approved by a
              Cognito <code className="font-mono">moderators</code> group member.
            </p>
          </div>
          {isModerator && dataSource === 'api' && (
            <button
              type="button"
              onClick={() => void loadQueue()}
              disabled={isLoading}
              className={UI_BUTTON_SECONDARY}
            >
              {isLoading ? 'Refreshing...' : 'Refresh queue'}
            </button>
          )}
        </div>
      </div>

      {!isModerator && (
        <div
          role="alert"
          className="rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 p-5 text-xs text-[#B91C1C]"
        >
          <p className="font-semibold">Moderator Access Required</p>
          <p className="mt-1">
            You must sign in with an account belonging to the Cognito{' '}
            <code className="font-mono">moderators</code> group. Authorization is enforced
            server-side on all moderation endpoints.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#DC2626]/35 bg-[#DC2626]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]"
        >
          {error}
        </div>
      )}

      {isModerator && (
        <div className="space-y-4">
          <h2 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
            Pending Submissions ({queue.length})
          </h2>

          {queue.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#E2E8F0] bg-[#F4F6F9] p-6 text-xs text-[#475569]">
              No pending submissions in the review queue.
            </div>
          ) : (
            <ul className="space-y-4">
              {queue.map((item) => {
                const safeUrl = item.sourceUrl ? sanitizeExternalUrl(item.sourceUrl) : null;
                const isBusy = busyId === item.id;
                return (
                  <li
                    key={item.id}
                    data-testid={`moderation-item-${item.id}`}
                    className="rounded-md border border-[#E2E8F0] bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <EvidenceChip variant={item.verificationStatus} />
                        <span className="font-mono text-[#475569]">{item.companyId}</span>
                        <span className="text-[#475569]">·</span>
                        <span className="font-semibold text-[#0F172A]">
                          {CLAIM_CATEGORY_LABELS[item.category]}
                        </span>
                        <span className="text-[#475569]">·</span>
                        <span className="text-[#475569]">{item.evidenceType}</span>
                      </div>
                      <span className="tabular-nums text-xs text-[#475569]">
                        {item.publishedOrSubmittedAt}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-[#0F172A]">{item.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                        {item.description}
                      </p>
                    </div>

                    {safeUrl && (
                      <p className="text-xs">
                        Source link:{' '}
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[#1D4ED8] underline"
                        >
                          {safeUrl}
                        </a>
                      </p>
                    )}

                    <div className="flex flex-col gap-3 border-t border-[#E2E8F0] pt-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <label
                          htmlFor={`reason-${item.id}`}
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          Decision note / rejection reason (required for rejection)
                        </label>
                        <input
                          id={`reason-${item.id}`}
                          type="text"
                          value={reasonsById[item.id] ?? ''}
                          onChange={(e) =>
                            setReasonsById((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="e.g., Verified against invoice or Unverified hearsay without source"
                          className="mt-1 min-h-10 w-full rounded-md border border-[#E2E8F0] bg-[#F4F6F9] px-3 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDecision(item, 'approve')}
                          className={UI_BUTTON_PRIMARY}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDecision(item, 'reject')}
                          className="tl-spring-btn inline-flex min-h-11 items-center justify-center rounded-md border border-[#DC2626]/40 bg-white px-4 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#DC2626]/10 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {decidedHistory.length > 0 && (
            <div className="pt-4">
              <h2 className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
                Recent Moderation Decisions ({decidedHistory.length})
              </h2>
              <ul className="mt-2 space-y-2">
                {decidedHistory.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-md border border-[#E2E8F0] bg-[#F4F6F9] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <EvidenceChip variant={item.verificationStatus} />
                      <span className="font-mono text-[11px] text-[#475569]">
                        Moderator: {item.moderationDecision?.moderatorSub ?? 'unknown'} ·{' '}
                        {item.moderationDecision?.decidedAt ?? ''}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-[#0F172A]">{item.title}</p>
                    {item.moderationDecision?.reason && (
                      <p className="mt-0.5 text-[#475569]">
                        Reason: {item.moderationDecision.reason}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
