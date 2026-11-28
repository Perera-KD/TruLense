import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Well-Architected cfn-guard CI guardrails', () => {
  const root = process.cwd();
  const guardPath = resolve(root, 'guardrails/trulense-wa.guard');
  const ciPath = resolve(root, '.github/workflows/ci.yml');
  const ledgerDir = resolve(root, 'aws-well-architected-review-ledger');

  it('maps every cfn-guard rule to a verified BP ID in the mcp_read ledger', () => {
    expect(existsSync(guardPath)).toBe(true);
    const guardContent = readFileSync(guardPath, 'utf8');

    const bpMatches = Array.from(guardContent.matchAll(/\b([A-Z]{3,4}\d{2}-BP\d{2})\b/g)).map(
      (m) => m[1],
    );
    const uniqueBps = Array.from(new Set(bpMatches));
    expect(uniqueBps.length).toBeGreaterThanOrEqual(6);

    const shardContents = readdirSync(ledgerDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => readFileSync(resolve(ledgerDir, f), 'utf8'))
      .join('\n');

    for (const bpId of uniqueBps) {
      expect(shardContents).toContain(`## ${bpId}`);
    }
  });

  it('provides positive dev/prod fixtures, negative violation fixtures, and CI cfn-guard execution', () => {
    expect(existsSync(resolve(root, 'guardrails/fixtures/pass-dev.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/pass-prod.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/pass-concurrency-disabled.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/fail-dynamodb-no-sse.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/fail-wildcard-iam.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/fail-no-throttle-no-alarm.yaml'))).toBe(true);
    expect(existsSync(resolve(root, 'guardrails/fixtures/fail-invalid-concurrency.yaml'))).toBe(true);

    const ciContent = readFileSync(ciPath, 'utf8');
    expect(ciContent).toContain('cfn-guard validate --rules guardrails/trulense-wa.guard --data infra/template.yaml');
    expect(ciContent).toContain('3.1.2');
    expect(ciContent).toContain('guardrails/fixtures/fail-*.yaml');
  });
});
