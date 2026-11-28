import { useRef, useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DEMO_COMPANIES } from '../data/demoCompanies';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { calculatePromiseGapScore } from '../utils/scoreCalculator';
import { SourceDrawer } from './SourceDrawer';
import { SubmissionModal } from './SubmissionModal';

function SourceDrawerHarness() {
  const [open, setOpen] = useState(false);
  const [focusedClaimId, setFocusedClaimId] = useState<string | null>(
    DEMO_COMPANIES[0].claims[0].id,
  );
  const company = DEMO_COMPANIES[0];
  const score = calculatePromiseGapScore(company.claims, company.evidenceSampleSize);

  return (
    <div>
      <button type="button">Background control</button>
      <button type="button" onClick={() => setOpen(true)}>
        Open drawer
      </button>
      <SourceDrawer
        isOpen={open}
        company={company}
        score={score}
        evidenceRecords={[]}
        focusedClaimId={focusedClaimId}
        onSelectClaim={setFocusedClaimId}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

function SubmissionModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button">Background control</button>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <SubmissionModal
        isOpen={open}
        companies={DEMO_COMPANIES}
        defaultCompanyId={DEMO_COMPANIES[0].id}
        onClose={() => setOpen(false)}
        onSubmitEvidence={async () => ({
          persistedToApi: false,
          record: {
            id: 'preview-1',
            companyId: DEMO_COMPANIES[0].id,
            category: 'pricing',
            evidenceType: 'customer_experience',
            polarity: 'negative',
            title: 'Preview',
            description: 'Preview description with at least twenty characters.',
            sourceUrl: null,
            sourcePlatform: 'Local',
            publishedOrSubmittedAt: new Date().toISOString(),
            provenance: 'user_submitted',
            verificationStatus: 'unverified',
            piiRedacted: false,
          },
        })}
      />
    </div>
  );
}

function EmptyDialogHarness() {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap({
    isOpen: open,
    dialogRef,
    onClose: () => setOpen(false),
  });

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open empty dialog
      </button>
      {open && (
        <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Empty dialog">
          <p>No focusable controls inside.</p>
        </div>
      )}
    </div>
  );
}

describe('Dialog keyboard focus management (SourceDrawer & SubmissionModal)', () => {
  it('traps Tab/Shift+Tab inside SourceDrawer, handles Escape, restores focus, and supports reopening', async () => {
    const user = userEvent.setup();
    render(<SourceDrawerHarness />);

    const openBtn = screen.getByRole('button', { name: 'Open drawer' });
    openBtn.focus();
    await user.click(openBtn);

    const dialog = screen.getByRole('dialog');
    const closeBtn = within(dialog).getByRole('button', { name: 'Close evidence drawer' });
    const showAllBtn = within(dialog).getByRole('button', {
      name: /Show all claims & score formula/i,
    });

    // Initial focus inside drawer
    expect(closeBtn).toHaveFocus();

    // Shift+Tab from first wraps to last
    await user.tab({ shift: true });
    expect(showAllBtn).toHaveFocus();

    // Tab from last wraps to first (never escapes to background control)
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Escape closes and restores focus to opener
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();

    // Reopen works identically
    await user.click(openBtn);
    const reopenedDialog = screen.getByRole('dialog');
    expect(
      within(reopenedDialog).getByRole('button', { name: 'Close evidence drawer' }),
    ).toHaveFocus();
  });

  it('traps Tab/Shift+Tab inside SubmissionModal, updates trap on success view, and restores focus on close', async () => {
    const user = userEvent.setup();
    render(<SubmissionModalHarness />);

    const openBtn = screen.getByRole('button', { name: 'Open modal' });
    openBtn.focus();
    await user.click(openBtn);

    const dialog = screen.getByRole('dialog');
    const closeBtn = within(dialog).getByRole('button', { name: 'Close modal' });
    const submitBtn = within(dialog).getByRole('button', { name: 'Submit evidence' });

    expect(closeBtn).toHaveFocus();

    // Shift+Tab from first wraps to last focusable element (Submit evidence)
    await user.tab({ shift: true });
    expect(submitBtn).toHaveFocus();

    // Tab from last wraps back to first (Close modal)
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Fill and submit -> dynamic content change to success view
    await user.type(
      within(dialog).getByRole('textbox', { name: /What actually happened/i }),
      'Uptime matched SLA across 12 months of production workloads.',
    );
    await user.click(submitBtn);

    const closePreviewBtn = await within(dialog).findByRole('button', { name: /Close preview/i });
    const submitAnotherBtn = within(dialog).getByRole('button', { name: 'Submit another' });
    closePreviewBtn.focus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: 'Close modal' })).toHaveFocus();
    await user.tab();
    expect(submitAnotherBtn).toHaveFocus();

    // Escape closes and restores focus to opener
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();
  });

  it('handles dialogs with no focusable elements safely', async () => {
    const user = userEvent.setup();
    render(<EmptyDialogHarness />);

    const openBtn = screen.getByRole('button', { name: 'Open empty dialog' });
    await user.click(openBtn);

    const dialog = screen.getByRole('dialog', { name: 'Empty dialog' });
    expect(dialog).toHaveFocus();

    await user.tab();
    expect(dialog).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();
  });
});
