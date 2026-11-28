import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';

Element.prototype.scrollIntoView = vi.fn();

describe('TruLense: Auditing Its Own Promises UI', () => {
  it('displays TruLense in the company list, toggles Before/After snapshots, and opens ledger findings', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. TruLense appears in the company list
    const trulenseButton = screen.getByRole('button', { name: /TruLense \(Self-Audit\)/i });
    expect(trulenseButton).toBeInTheDocument();

    // 2. Navigate to TruLense dedicated profile
    await user.click(trulenseButton);
    expect(
      screen.getByRole('heading', { level: 1, name: 'TruLense (Self-Audit)' }),
    ).toBeInTheDocument();

    const panel = screen.getByTestId('trulense-self-audit-panel');
    expect(panel).toBeInTheDocument();

    // 3. Default After state shows verified ledger score (57% match / Gap 43) and metadata
    expect(screen.getByTestId('promise-gap-verdict')).toHaveTextContent('Matches 57% of claims');
    expect(screen.getByTestId('promise-gap-score-value')).toHaveTextContent('43');
    expect(within(panel).getByText(/2026-11-28T10:06:04Z/)).toBeInTheDocument();
    expect(within(panel).getByText(/Documentation & Scope Limitations/i)).toBeInTheDocument();

    // 4. Toggle to Before (Original Review) and verify deterministic Before score (45% / Gap 55)
    const beforeToggle = within(panel).getByRole('button', {
      name: /Before \(Original Review\)/i,
    });
    await user.click(beforeToggle);
    expect(beforeToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('promise-gap-verdict')).toHaveTextContent('Matches 45% of claims');
    expect(screen.getByTestId('promise-gap-score-value')).toHaveTextContent('55');
    expect(within(panel).getByText(/2026-11-28T04:43:00Z/)).toBeInTheDocument();

    // 5. Toggle back to After and click through to ledger findings & remediation evidence
    const afterToggle = within(panel).getByRole('button', {
      name: /After \(Verified Ledger\)/i,
    });
    await user.click(afterToggle);
    expect(afterToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('promise-gap-verdict')).toHaveTextContent('Matches 57% of claims');

    const inspectButtons = within(panel).getAllByRole('button', {
      name: /Inspect ledger findings & remediation/i,
    });
    await user.click(inspectButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    const ledgerSection = within(dialog).getByTestId('ledger-findings-drawer-section');
    expect(ledgerSection).toBeInTheDocument();
    expect(within(ledgerSection).getByText(/Documented Remediation Evidence/i)).toBeInTheDocument();
    expect(within(ledgerSection).getByText(/OPS06-BP01/i)).toBeInTheDocument();
  });
});
