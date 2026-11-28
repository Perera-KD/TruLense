import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';

Element.prototype.scrollIntoView = vi.fn();

describe('Trulense App (Refactored 3-Layer Presentation)', () => {
  it('renders Search-first home with scope note and filters companies', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: /Check whether a company keeps its promises/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Scope note: Demo dataset covering/i)).toBeInTheDocument();

    // 5 per page initially, 9 total revealed via "Show 4 more (Show all 9)"
    expect(screen.getByText('TruLense (Self-Audit)')).toBeInTheDocument();
    expect(screen.queryByText('Veritas Backup')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Show 4 more \(Show all 9\)/i }));
    expect(screen.getByText('Veritas Backup')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Show less/i }));
    expect(screen.queryByText('Veritas Backup')).not.toBeInTheDocument();

    const input = screen.getByRole('searchbox', { name: 'Search companies' });
    await user.type(input, 'SwiftPay');
    expect(screen.getByText('SwiftPay Financial')).toBeInTheDocument();
    expect(screen.queryByText('CloudPulse Hosting')).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'NonExistentBrand');
    expect(screen.getByText(/No company matches/i)).toBeInTheDocument();
  });

  it('shows 3-layer progressive disclosure, categorical confidence, inline citations, and Peak-End verdict', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /CloudPulse Hosting/i }));

    expect(screen.getByRole('heading', { level: 1, name: 'CloudPulse Hosting' })).toBeInTheDocument();
    expect(screen.getByTestId('promise-gap-verdict')).toHaveTextContent(/Matches \d+% of claims/);
    expect(screen.getByText('High Evidence')).toBeInTheDocument();
    expect(screen.getByText(/Verified Verdict & Actionable Next Step/i)).toBeInTheDocument();

    // Open Layer 3 Evidence Drawer from "Why this score?"
    await user.click(screen.getByRole('button', { name: /Why this score\?/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Open Layer 3 Evidence Drawer from GapMeter "Inspect raw evidence"
    const inspectButtons = screen.getAllByRole('button', { name: /Inspect raw evidence/i });
    await user.click(inspectButtons[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Evidence & Source Clause/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');
  });

  it('supports Blind Comparison Mode, Highlight Differences, and up to 4 brands on Compare screen', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Compare companies' }));
    expect(
      screen.getByRole('heading', { level: 1, name: /Compare promises side by side/i }),
    ).toBeInTheDocument();

    // Toggle Blind Comparison Mode (client-side masking)
    const blindBtn = screen.getByRole('button', { name: /Blind Comparison Mode/i });
    await user.click(blindBtn);
    expect(blindBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText('Brand A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Brand B').length).toBeGreaterThan(0);

    // Toggle Highlight Differences
    const diffBtn = screen.getByRole('button', { name: /Highlight Differences/i });
    await user.click(diffBtn);
    expect(diffBtn).toHaveAttribute('aria-pressed', 'true');

    // Add 4th brand
    await user.click(screen.getByRole('button', { name: /\+ Add brand \(3\/4\)/i }));
    expect(screen.getAllByText('Brand D').length).toBeGreaterThan(0);
  });

  it('validates submission modal inputs and shows success preview on valid input', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Submit evidence' }));
    const dialog = screen.getByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText(/Company/i), 'comp-cloudpulse');
    await user.type(within(dialog).getByLabelText(/Source or proof URL/i), 'https://cloudpulse.example.com/sla');
    await user.type(
      within(dialog).getByRole('textbox', { name: /What actually happened/i }),
      'Uptime matched SLA across 12 months of production workloads.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Submit evidence' }));
    expect(screen.getByText(/Validation passed \(Demo Preview\)/i)).toBeInTheDocument();
  });
});
