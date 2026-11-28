import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_COMPANIES } from '../data/demoCompanies';
import * as companyService from '../services/companyService';
import { ClaimExtractorPanel } from './ClaimExtractorPanel';

describe('ClaimExtractorPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('runs local mock extraction in demo mode and marks claims as unverified', async () => {
    const user = userEvent.setup();
    render(<ClaimExtractorPanel company={DEMO_COMPANIES[0]} dataSource="demo" />);

    const textarea = screen.getByLabelText(/Paste pricing or terms-page text/i);
    await user.type(
      textarea,
      'Zero hidden fees on all monthly plans. Cancel anytime with one click.',
    );
    await user.click(screen.getByRole('button', { name: 'Extract claims' }));

    expect(await screen.findByTestId('claim-extractor-provider-badge')).toHaveTextContent(
      /Mock \/ Demo/i,
    );
    expect(screen.getByText(/AI-generated · Requires human\/evidence verification/i)).toBeInTheDocument();
  });

  it('displays real Bedrock badge and extracted claims in API mode, and handles 503 errors truthfully', async () => {
    const user = userEvent.setup();
    const extractSpy = vi
      .spyOn(companyService, 'extractClaimsFromPageContent')
      .mockResolvedValueOnce({
        status: 'available',
        companyId: DEMO_COMPANIES[0].id,
        companyName: DEMO_COMPANIES[0].name,
        extraction: {
          provider: 'amazon-bedrock',
          modelId: 'amazon.nova-micro-v1:0',
          promptVersion: 'v1.0.0-bedrock-extract',
          companyId: DEMO_COMPANIES[0].id,
          sourceLabel: 'Company-provided pricing/terms',
          aiGenerated: true,
          requiresHumanVerification: true,
          extractedClaims: [
            {
              category: 'pricing',
              claimText: 'Flat $29/month pricing with zero egress fees.',
              sourceSection: 'Pricing Table',
              confidenceNote: 'Extracted by Nova Micro.',
            },
          ],
          uncertaintyNotes: [],
          injectionFlagged: false,
          inputHash: 'abc123',
          cached: false,
          inputTruncated: false,
        },
      });

    render(<ClaimExtractorPanel company={DEMO_COMPANIES[0]} dataSource="api" />);

    const panel = screen.getByTestId('claim-extractor-panel');
    await user.type(
      within(panel).getByLabelText(/Paste pricing or terms-page text/i),
      'Flat $29/month pricing with zero egress fees on all production clusters.',
    );
    await user.click(within(panel).getByRole('button', { name: 'Extract claims' }));

    expect(await within(panel).findByTestId('claim-extractor-provider-badge')).toHaveTextContent(
      'Amazon Bedrock (amazon.nova-micro-v1:0)',
    );
    expect(within(panel).getByText('Flat $29/month pricing with zero egress fees.')).toBeInTheDocument();

    // Error state on Bedrock unavailability
    extractSpy.mockRejectedValueOnce(new Error('Amazon Bedrock model access is unavailable.'));
    await user.click(within(panel).getByRole('button', { name: 'Extract claims' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      /Amazon Bedrock model access is unavailable/i,
    );
  });
});
