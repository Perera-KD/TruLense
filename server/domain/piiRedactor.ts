/**
 * Defense-in-depth input sanitization and PII redaction.
 * Note: Automated redaction reduces risk but does not guarantee 100% PII removal;
 * users are also instructed not to submit personal data, and moderation is required.
 */
export function sanitizePlainText(input: string): string {
  // Strip HTML tags and non-printable control characters (except newlines/tabs)
  // eslint-disable-next-line no-control-regex
  return input.replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function redactPii(input: string): { text: string; redacted: boolean } {
  let redacted = false;
  let text = input;

  // Email addresses
  const emailRegex = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
  if (emailRegex.test(text)) {
    redacted = true;
    text = text.replace(emailRegex, '[REDACTED_EMAIL]');
  }

  // SSN / long numeric account IDs (9+ contiguous or dashed digits)
  const ssnOrAccountRegex = /\b(?:\d{3}-\d{2}-\d{4}|\d{9,16})\b/g;
  if (ssnOrAccountRegex.test(text)) {
    redacted = true;
    text = text.replace(ssnOrAccountRegex, '[REDACTED_NUMBER]');
  }

  // Phone numbers (international or US-like 10+ digit patterns with separators)
  const phoneRegex = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
  if (phoneRegex.test(text)) {
    redacted = true;
    text = text.replace(phoneRegex, '[REDACTED_PHONE]');
  }

  return { text, redacted };
}
