import { describe, expect, it } from 'vitest';
import {
  rankEvidenceByTrust,
  selectStrongestEvidence,
} from '../../shared/domain/evidenceTrustRanker.ts';
import type { EvidenceRecord } from '../../shared/domain/types.ts';

function makeRecord(overrides: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'ev-1',
    companyId: 'comp-cloudpulse',
    category: 'pricing',
    evidenceType: 'customer_experience',
    polarity: 'negative',
    title: 'Sample evidence',
    description: 'Sample evidence description for trust ranking.',
    sourceUrl: null,
    sourcePlatform: 'Community',
    publishedOrSubmittedAt: '2026-11-28T00:00:00.000Z',
    provenance: 'user_submitted',
    verificationStatus: 'verified',
    piiRedacted: false,
    ...overrides,
  };
}

describe('Evidence trust ranking and verified-only highlights', () => {
  it('strictly excludes pending, rejected, and unverified evidence (including unverified independent reports)', () => {
    const records: EvidenceRecord[] = [
      makeRecord({
        id: 'ev-pending',
        verificationStatus: 'pending',
        evidenceType: 'independent_report',
        provenance: 'independent_source',
        sourceUrl: 'https://example.com/pending',
      }),
      makeRecord({
        id: 'ev-rejected',
        verificationStatus: 'rejected',
        evidenceType: 'independent_report',
        sourceUrl: 'https://example.com/rejected',
      }),
      makeRecord({
        id: 'ev-unverified-indep',
        verificationStatus: 'unverified',
        evidenceType: 'independent_report',
        provenance: 'independent_source',
        sourceUrl: 'https://example.com/unverified',
      }),
      makeRecord({
        id: 'ev-demo',
        verificationStatus: 'demo_sample',
        provenance: 'demo_seed',
      }),
    ];

    expect(rankEvidenceByTrust(records, { allowDemoSample: false })).toHaveLength(0);
    expect(selectStrongestEvidence(records, 'negative', { allowDemoSample: false })).toBeNull();

    // Even when allowDemoSample is true, pending/rejected/unverified stay excluded
    const withDemo = rankEvidenceByTrust(records, { allowDemoSample: true });
    expect(withDemo).toHaveLength(1);
    expect(withDemo[0].record.id).toBe('ev-demo');
  });

  it('ranks verified independent reports with HTTPS links above user experiences without URLs deterministically', () => {
    const lowTrust = makeRecord({
      id: 'ev-b',
      verificationStatus: 'verified',
      evidenceType: 'customer_experience',
      provenance: 'user_submitted',
      sourceUrl: null,
      publishedOrSubmittedAt: '2026-11-28T12:00:00.000Z', // newer, but lower trust
    });
    const highTrust = makeRecord({
      id: 'ev-a',
      verificationStatus: 'verified',
      evidenceType: 'independent_report',
      provenance: 'independent_source',
      sourceUrl: 'https://watchdog.example.com/report',
      publishedOrSubmittedAt: '2026-11-20T00:00:00.000Z',
    });

    const ranked = rankEvidenceByTrust([lowTrust, highTrust]);
    expect(ranked.map((r) => r.record.id)).toEqual(['ev-a', 'ev-b']);
    expect(ranked[0].trustReason).toContain('Verified');
    expect(ranked[0].trustReason).toContain('Independent report');
    expect(ranked[0].trustReason).toContain('HTTPS source linked');
    expect(ranked[1].trustReason).toContain('No external source URL');

    // Deterministic tie-breaker: same trustScore -> newer date, then id ascending
    const tie1 = makeRecord({ id: 'ev-tie-2', publishedOrSubmittedAt: '2026-11-28T01:00:00.000Z' });
    const tie2 = makeRecord({ id: 'ev-tie-1', publishedOrSubmittedAt: '2026-11-28T01:00:00.000Z' });
    const tieRanked = rankEvidenceByTrust([tie1, tie2]);
    expect(tieRanked.map((r) => r.record.id)).toEqual(['ev-tie-1', 'ev-tie-2']);
  });
});
