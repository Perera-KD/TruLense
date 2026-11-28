import { describe, expect, it } from 'vitest';
import { sanitizeExternalUrl } from './urlSanitizer';

describe('sanitizeExternalUrl', () => {
  it('allows valid https URLs and normalizes whitespace', () => {
    expect(sanitizeExternalUrl('  https://example.com/claims?id=1  ')).toBe(
      'https://example.com/claims?id=1',
    );
  });

  it('rejects javascript:, data:, and http: URLs', () => {
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeExternalUrl('http://insecure.example.com')).toBeNull();
  });

  it('rejects empty or malformed strings', () => {
    expect(sanitizeExternalUrl('')).toBeNull();
    expect(sanitizeExternalUrl('not-a-valid-url')).toBeNull();
  });
});
