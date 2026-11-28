import { describe, expect, it } from 'vitest';
import { calculatePromiseGapScore } from '../../shared/domain/scoreCalculator.ts';
import type { DemoCompany, EvidenceRecord } from '../../shared/domain/types.ts';
import { CompanyService } from '../application/companyService.ts';
import { EvidenceService } from '../application/evidenceService.ts';
import { ConflictError } from '../domain/errors.ts';
import { LocalJsonStore } from '../infrastructure/persistence/localJsonStore.ts';

function makeLiveCompany(id = 'comp-live-audit'): DemoCompany {
  return {
    id,
    name: 'Live Audit Corp',
    slug: 'live-audit-corp',
    industry: 'Cloud',
    tagline: 'Live API company.',
    websiteDisplay: 'liveaudit.example.com',
    isDemoData: false,
    evidenceSampleSize: 0,
    lastUpdatedLabel: 'Live',
    aiSummaryNote: 'Live company.',
    claims: [
      {
        id: 'la-1',
        category: 'pricing',
        claimText: 'Zero hidden fees.',
        sourceLabel: 'Pricing Page',
        alignment: 'fulfilled',
        evidenceStrength: 'high',
        summaryFinding: 'Aligned.',
        supportingCount: 0,
        contradictingCount: 0,
      },
    ],
    insights: [],
  };
}

describe('Deterministic score and confidence verified-only integrity', () => {
  it('excludes demo_sample, pending, and rejected evidence from live API sample size and confidence', async () => {
    const liveCompany = makeLiveCompany();
    const seededRecords: EvidenceRecord[] = [];
    // Seed 60 demo_sample records (enough to reach Medium >= 50 if mistakenly counted)
    for (let i = 0; i < 60; i += 1) {
      seededRecords.push({
        id: `demo-${i}`,
        companyId: liveCompany.id,
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'positive',
        title: `Demo ${i}`,
        description: `Demo sample record ${i} should not inflate live confidence.`,
        sourceUrl: null,
        sourcePlatform: 'Demo',
        publishedOrSubmittedAt: '2026-11-28T00:00:00.000Z',
        provenance: 'demo_seed',
        verificationStatus: 'demo_sample',
        piiRedacted: false,
      });
    }

    const store = new LocalJsonStore(null);
    // Inject live company & demo_sample records via internal state for isolated unit test
    const state = (store as unknown as { state: { companies: DemoCompany[]; evidence: EvidenceRecord[] } }).state;
    state.companies.push(liveCompany);
    state.evidence.push(...seededRecords);

    const companySvc = new CompanyService(store, store);
    const evidenceSvc = new EvidenceService(store, store);

    // 1. Demo samples cannot inflate confidence in live API mode
    const initialScore = await companySvc.getCompanyScore(liveCompany.id);
    expect(initialScore.evidenceSampleSize).toBe(0);
    expect(initialScore.score.confidenceLevel).toBe('Low');

    // 2. Pending submission cannot change score or confidence
    const pendingEv = await evidenceSvc.submitEvidence({
      companyId: liveCompany.id,
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      description: 'Pending submission must not change live score or confidence.',
    });
    const afterPending = await companySvc.getCompanyScore(liveCompany.id);
    expect(afterPending.evidenceSampleSize).toBe(0);
    expect(afterPending.score).toEqual(initialScore.score);

    // 3. Rejected submission cannot change score or confidence
    const toReject = await evidenceSvc.submitEvidence({
      companyId: liveCompany.id,
      category: 'pricing',
      evidenceType: 'customer_experience',
      polarity: 'negative',
      description: 'Rejected submission must not change live score or confidence.',
    });
    await evidenceSvc.moderateEvidence({
      companyId: liveCompany.id,
      evidenceId: toReject.id,
      action: 'reject',
      reason: 'Unverifiable claim without evidence.',
      moderatorSub: 'mod-1',
    });
    const afterReject = await companySvc.getCompanyScore(liveCompany.id);
    expect(afterReject.evidenceSampleSize).toBe(0);
    expect(afterReject.score).toEqual(initialScore.score);

    // 4. Approval updates verified sample size, score, and confidence exactly once
    await evidenceSvc.moderateEvidence({
      companyId: liveCompany.id,
      evidenceId: pendingEv.id,
      action: 'approve',
      moderatorSub: 'mod-1',
    });
    const afterApprove = await companySvc.getCompanyScore(liveCompany.id);
    expect(afterApprove.evidenceSampleSize).toBe(1);
    expect(afterApprove.score).toEqual(calculatePromiseGapScore(liveCompany.claims, 1));
    expect(afterApprove.score.gapScore).not.toBe(initialScore.score.gapScore);

    // 5. Repeated moderation decision fails with ConflictError and cannot double-count
    await expect(
      evidenceSvc.moderateEvidence({
        companyId: liveCompany.id,
        evidenceId: pendingEv.id,
        action: 'approve',
        moderatorSub: 'mod-2',
      }),
    ).rejects.toThrow(ConflictError);

    const afterRepeat = await companySvc.getCompanyScore(liveCompany.id);
    expect(afterRepeat.evidenceSampleSize).toBe(1);
    expect(afterRepeat.score).toEqual(afterApprove.score);
  });

  it('reaches Medium confidence at >= 50 verified records and High at >= 150 verified records', async () => {
    const liveCompany = makeLiveCompany('comp-live-conf');
    const store = new LocalJsonStore(null);
    const state = (store as unknown as { state: { companies: DemoCompany[]; evidence: EvidenceRecord[] } }).state;
    state.companies.push(liveCompany);

    for (let i = 0; i < 50; i += 1) {
      state.evidence.push({
        id: `ver-${i}`,
        companyId: liveCompany.id,
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'positive',
        title: `Verified ${i}`,
        description: `Verified evidence ${i}`,
        sourceUrl: null,
        sourcePlatform: 'Community',
        publishedOrSubmittedAt: '2026-11-28T00:00:00.000Z',
        provenance: 'user_submitted',
        verificationStatus: 'verified',
        piiRedacted: false,
      });
    }

    const companySvc = new CompanyService(store, store);
    const medScore = await companySvc.getCompanyScore(liveCompany.id);
    expect(medScore.evidenceSampleSize).toBe(50);
    expect(medScore.score.confidenceLevel).toBe('Medium');

    for (let i = 50; i < 150; i += 1) {
      state.evidence.push({
        id: `ver-${i}`,
        companyId: liveCompany.id,
        category: 'pricing',
        evidenceType: 'customer_experience',
        polarity: 'positive',
        title: `Verified ${i}`,
        description: `Verified evidence ${i}`,
        sourceUrl: null,
        sourcePlatform: 'Community',
        publishedOrSubmittedAt: '2026-11-28T00:00:00.000Z',
        provenance: 'user_submitted',
        verificationStatus: 'verified',
        piiRedacted: false,
      });
    }

    const highScore = await companySvc.getCompanyScore(liveCompany.id);
    expect(highScore.evidenceSampleSize).toBe(150);
    expect(highScore.score.confidenceLevel).toBe('High');
  });
});
