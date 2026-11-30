/**
 * Bank-specific authentication policies and deterministic email format rules.
 *
 * IMPORTANT SECURITY LIMITATION:
 * Live Indian bank notification email templates and DKIM/SPF/DMARC configurations
 * vary across alert gateways and must be verified against genuine bank samples
 * before enabling in production. All real bank integrations default to
 * `enabledByDefault: false` until explicitly verified and enabled via `ENABLED_BANKS`.
 */

export const BANK_POLICIES = {
  HDFC: {
    bankCode: 'HDFC',
    displayName: 'HDFC Bank',
    enabledByDefault: false,
    approvedDomains: ['alerts.hdfcbank.net', 'hdfcbank.net', 'hdfcbank.com'],
    authPolicy: {
      requireSpf: true,
      requireDkim: true,
      requireDmarc: true,
      requireAlignedDkimDomain: true,
    },
    subjectHint: /(?:credit\s*alert|credited|upi|update\s+on\s+your\s+hdfc)/i,
    amountPatterns: [
      /(?:rs\.?|inr|₹)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\s*(?:is|has\s+been)?\s*credited/i,
      /credited\s+(?:with|by)\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    ],
    utrPatterns: [
      /\b(?:utr|upi\s*ref(?:\s*no\.?)?|reference\s*(?:no\.?|number)?|rrn)\s*[:\-]?\s*([0-9]{12}|[A-Z0-9]{12,22})\b/i,
      /\bUPI\/([0-9]{12})\b/i,
    ],
    accountPatterns: [
      /\ba\/c\s*(?:no\.?|number)?\s*[:\-]?\s*(?:x+|\*+)([0-9]{4})\b/i,
      /\baccount\s*(?:ending\s*(?:with|in)|no\.?)?\s*[:\-]?\s*(?:x+|\*+)?([0-9]{4})\b/i,
    ],
    timestampPatterns: [
      /\bon\s+(\d{2}[-\/]\d{2}[-\/]\d{2,4}(?:\s+(?:at\s+)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)?(?:\s*IST)?)/i,
      /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/,
    ],
  },

  ICICI: {
    bankCode: 'ICICI',
    displayName: 'ICICI Bank',
    enabledByDefault: false,
    approvedDomains: ['icicibank.com', 'alerts.icicibank.com'],
    authPolicy: {
      requireSpf: true,
      requireDkim: true,
      requireDmarc: true,
      requireAlignedDkimDomain: true,
    },
    subjectHint: /(?:icici|credited|upi|transaction\s+alert)/i,
    amountPatterns: [
      /(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:is|has\s+been)?\s*credited/i,
      /credited\s+(?:with|for)\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    ],
    utrPatterns: [
      /\b(?:upi\s*(?:ref|txn)\s*(?:no\.?|id)?|utr|rrn)\s*[:\-]?\s*([0-9]{12}|[A-Z0-9]{12,22})\b/i,
    ],
    accountPatterns: [
      /\ba\/c\s*(?:x+|\*+)([0-9]{4})\b/i,
      /\baccount\s*(?:x+|\*+)([0-9]{4})\b/i,
    ],
    timestampPatterns: [
      /\bon\s+(\d{2}[-\/][A-Za-z]{3}[-\/]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)?(?:\s*IST)?)/i,
      /\bon\s+(\d{2}[-\/]\d{2}[-\/]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*IST)?)/i,
      /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/,
    ],
  },

  SBI: {
    bankCode: 'SBI',
    displayName: 'State Bank of India',
    enabledByDefault: false,
    approvedDomains: ['sbi.co.in', 'alerts.sbi.co.in'],
    authPolicy: {
      requireSpf: true,
      requireDkim: true,
      requireDmarc: true,
      requireAlignedDkimDomain: true,
    },
    subjectHint: /(?:sbi|credited|upi)/i,
    amountPatterns: [
      /credited\s+by\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
      /(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*credited/i,
    ],
    utrPatterns: [
      /\b(?:ref\s*no\.?|utr|upi\s*ref)\s*[:\-]?\s*([0-9]{12}|[A-Z0-9]{12,22})\b/i,
    ],
    accountPatterns: [
      /\ba\/c\s*(?:no\.?)?\s*(?:x+|\*+)([0-9]{4})\b/i,
    ],
    timestampPatterns: [
      /\bon\s+(\d{2}[-\/]\d{2}[-\/]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*IST)?)/i,
      /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/,
    ],
  },

  AXIS: {
    bankCode: 'AXIS',
    displayName: 'Axis Bank',
    enabledByDefault: false,
    approvedDomains: ['axisbank.com', 'alerts.axisbank.com'],
    authPolicy: {
      requireSpf: true,
      requireDkim: true,
      requireDmarc: true,
      requireAlignedDkimDomain: true,
    },
    subjectHint: /(?:axis|credited|upi)/i,
    amountPatterns: [
      /(?:inr|rs\.?|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:was|has\s+been)?\s*credited/i,
    ],
    utrPatterns: [
      /\b(?:utr|rrn|upi\s*ref)\s*[:\-]?\s*([0-9]{12}|[A-Z0-9]{12,22})\b/i,
    ],
    accountPatterns: [
      /\ba\/c\s*(?:no\.?)?\s*(?:x+|\*+)([0-9]{4})\b/i,
    ],
    timestampPatterns: [
      /\bon\s+(\d{2}[-\/]\d{2}[-\/]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*IST)?)/i,
      /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/,
    ],
  },
};

export function resolveEnabledBanks(enabledBanksEnv = '') {
  const explicit = new Set(
    String(enabledBanksEnv || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );

  const result = {};
  for (const [code, policy] of Object.entries(BANK_POLICIES)) {
    result[code] = {
      ...policy,
      enabled: policy.enabledByDefault || explicit.has(code),
    };
  }
  return result;
}

export function extractEmailDomain(address = '') {
  const match = String(address).trim().toLowerCase().match(/@([a-z0-9.-]+)>?$/);
  return match?.[1] || '';
}

export function findBankPolicyByDomain(senderDomain, policies) {
  const normalized = String(senderDomain || '').trim().toLowerCase();
  if (!normalized) return null;

  for (const policy of Object.values(policies)) {
    if (policy.approvedDomains.includes(normalized)) {
      return policy;
    }
  }
  return null;
}
