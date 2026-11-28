import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as companyService from '../services/companyService';
import type { EvidenceRecord } from '../types/trulense';
import { ModerationQueueScreen } from './ModerationQueueScreen';

const PENDING_ITEMS: EvidenceRecord[] = [
  {
    id: 'ev-pending-1',
    companyId: 'comp-cloudpulse',
    category: 'pricing',
    evidenceType: 'independent_report',
    polarity: 'negative',
    title: 'Billing discrepancy report',
    description: 'Customer invoice showed undocumented bandwidth surcharge.',
    sourceUrl: 'https://example.com/report-1',
    sourcePlatform: 'Community Submission (Local)',
    publishedOrSubmittedAt: '2026-11-28T10:00:00.000Z',
    provenance: 'user_submitted',
    verificationStatus: 'pending',
    piiRedacted: false,
  },
  {
    id: 'ev-pending-2',
    companyId: 'comp-swiftpay',
    category: 'support',
    evidenceType: 'customer_experience',
    polarity: 'negative',
    title: 'Unsubstantiated claim',
    description: 'Very vague report without verifiable details.',
    sourceUrl: null,
    sourcePlatform: 'Community Submission (Local)',
    publishedOrSubmittedAt: '2026-11-28T10:05:00.000Z',
    provenance: 'user_submitted',
    verificationStatus: 'pending',
    piiRedacted: false,
  },
];

describe('ModerationQueueScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-moderators with a clear access notice', () => {
    render(<ModerationQueueScreen dataSource="api" isModerator={false} />);
    expect(screen.getByText(/Moderator Access Required/i)).toBeInTheDocument();
    expect(screen.queryByText(/Pending Submissions/i)).not.toBeInTheDocument();
  });

  it('renders pending queue, validates rejection reason, and records approve/reject decisions', async () => {
    const user = userEvent.setup();
    vi.spyOn(companyService, 'fetchPendingModerationQueue').mockResolvedValue(PENDING_ITEMS);
    const decideSpy = vi
      .spyOn(companyService, 'submitModerationDecision')
      .mockImplementation(async (params) => {
        const base = PENDING_ITEMS.find((i) => i.id === params.evidenceId)!;
        return {
          ...base,
          verificationStatus: params.action === 'approve' ? 'verified' : 'rejected',
          moderationDecision: {
            action: params.action,
            moderatorSub: 'mod-alice',
            decidedAt: '2026-11-28T10:15:00.000Z',
            reason: params.reason ?? null,
            previousStatus: 'pending',
            newStatus: params.action === 'approve' ? 'verified' : 'rejected',
          },
        };
      });

    render(<ModerationQueueScreen dataSource="api" isModerator />);

    // Both pending items appear
    const item1 = await screen.findByTestId('moderation-item-ev-pending-1');
    const item2 = await screen.findByTestId('moderation-item-ev-pending-2');
    expect(within(item1).getByRole('link', { name: 'https://example.com/report-1' })).toBeInTheDocument();

    // Approve item 1
    await user.click(within(item1).getByRole('button', { name: 'Approve' }));
    expect(decideSpy).toHaveBeenCalledWith(
      {
        companyId: 'comp-cloudpulse',
        evidenceId: 'ev-pending-1',
        action: 'approve',
        reason: undefined,
      },
      'api',
    );
    expect(screen.queryByTestId('moderation-item-ev-pending-1')).not.toBeInTheDocument();

    // Attempt reject on item 2 without reason -> shows validation error
    await user.click(within(item2).getByRole('button', { name: 'Reject' }));
    expect(
      screen.getByText(/Please enter a rejection reason \(at least 5 characters\)/i),
    ).toBeInTheDocument();

    // Enter valid reason and reject item 2
    await user.type(
      within(item2).getByLabelText(/Decision note \/ rejection reason/i),
      'Lacks verifiable source',
    );
    await user.click(within(item2).getByRole('button', { name: 'Reject' }));
    expect(decideSpy).toHaveBeenCalledWith(
      {
        companyId: 'comp-swiftpay',
        evidenceId: 'ev-pending-2',
        action: 'reject',
        reason: 'Lacks verifiable source',
      },
      'api',
    );
    expect(screen.getByText(/Recent Moderation Decisions \(2\)/i)).toBeInTheDocument();
  });
});
