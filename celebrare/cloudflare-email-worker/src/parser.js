import { extractEmailDomain } from './bankPolicies.js';

const CELEBRARE_REF_PATTERN = /\b(CEL-[A-Z0-9]{4,16})\b/i;
const VPA_PATTERN = /\b([a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,})\b/g;

const CREDIT_PATTERNS = [
  /\b(?:has\s+been\s+credited|is\s+credited|credited\s+(?:to|with|by)|upi\s+credit|amount\s+credited)\b/i,
];
const DEBIT_PATTERNS = [
  /\b(?:debited|withdrawn|spent|paid\s+to|sent\s+via\s+upi|upi\s+debit)\b/i,
];

const MONTHS = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function stripHtml(html = '') {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts raw top-level headers in order from raw RFC 5322 email bytes/text
 * BEFORE the first blank line, preserving exact top-to-bottom header order.
 */
export function extractTopHeaders(rawText = '') {
  const headerBlock = String(rawText).split(/\r?\n\r?\n/, 1)[0] || '';
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, ' ');
  const headers = [];

  for (const line of unfolded.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      headers.push({
        name: line.slice(0, colonIdx).trim().toLowerCase(),
        value: line.slice(colonIdx + 1).trim(),
      });
    }
  }
  return headers;
}

/**
 * Parses ONLY the trusted Cloudflare-stamped Authentication-Results header.
 *
 * Security rule:
 * Never trust sender-supplied Authentication-Results headers!
 * Attackers can prepend/append forged Authentication-Results headers.
 * Cloudflare Email Routing stamps its own Authentication-Results header at the
 * edge (topmost `authentication-results` header before external `Received` hops)
 * with Cloudflare's configured authserv-id (e.g. `mx.cloudflare.net` or `cloudflare`).
 */
export function parseTrustedCloudflareAuth(
  orderedHeaders = [],
  trustedAuthservIds = ['mx.cloudflare.net', 'cloudflare']
) {
  let seenExternalReceived = false;
  let trustedHeaderValue = null;
  let detectedSpoofedAuthHeader = false;

  for (const h of orderedHeaders) {
    if (h.name === 'received') {
      const val = h.value.toLowerCase();
      // Once we cross a non-Cloudflare Received hop, subsequent Authentication-Results are sender-supplied
      if (!val.includes('cloudflare')) {
        seenExternalReceived = true;
      }
      continue;
    }

    if (h.name === 'authentication-results') {
      const authservId = h.value.split(';', 1)[0].trim().toLowerCase();
      const matchesCloudflare = trustedAuthservIds.some(
        (id) => authservId === id || authservId.endsWith(`.${id}`)
      );

      if (!seenExternalReceived && matchesCloudflare && trustedHeaderValue === null) {
        trustedHeaderValue = h.value;
      } else {
        detectedSpoofedAuthHeader = true;
      }
    }
  }

  if (!trustedHeaderValue) {
    return {
      trustedSource: false,
      detectedSpoofedAuthHeader,
      authservId: null,
      spfPass: false,
      dkimPass: false,
      dmarcPass: false,
      dkimDomain: null,
      spfMailFromDomain: null,
      headerFromDomain: null,
    };
  }

  const normalized = trustedHeaderValue.toLowerCase();
  const authservId = trustedHeaderValue.split(';', 1)[0].trim().toLowerCase();
  const dkimDomainMatch = normalized.match(/\bdkim=pass\b[^;]*\bheader\.d=([a-z0-9.-]+)/);
  const spfMailFromMatch = normalized.match(/\bspf=pass\b[^;]*\bsmtp\.mailfrom=([^\s;]+)/);
  const headerFromMatch = normalized.match(/\bdmarc=pass\b[^;]*\bheader\.from=([a-z0-9.-]+)/);

  return {
    trustedSource: true,
    detectedSpoofedAuthHeader,
    authservId,
    spfPass: /\bspf=pass\b/.test(normalized),
    dkimPass: /\bdkim=pass\b/.test(normalized),
    dmarcPass: /\bdmarc=pass\b/.test(normalized),
    dkimDomain: dkimDomainMatch?.[1] || null,
    spfMailFromDomain: spfMailFromMatch?.[1]
      ? extractEmailDomain(spfMailFromMatch[1]) || spfMailFromMatch[1]
      : null,
    headerFromDomain: headerFromMatch?.[1] || null,
  };
}

export function evaluateBankAuthPolicy({ senderFrom, auth, policy }) {
  const fromDomain = extractEmailDomain(senderFrom);
  if (!auth?.trustedSource) {
    return {
      ok: false,
      authenticatedDomain: null,
      reason: 'Missing trusted Cloudflare Authentication-Results header',
    };
  }

  if (!policy) {
    return {
      ok: false,
      authenticatedDomain: fromDomain || null,
      reason: `Sender domain "${fromDomain}" is not in the approved bank allowlist`,
    };
  }

  if (!policy.enabled) {
    return {
      ok: false,
      authenticatedDomain: fromDomain,
      reason: `Bank parser "${policy.bankCode}" is disabled by default until verified against live bank samples`,
    };
  }

  const { requireSpf, requireDkim, requireDmarc, requireAlignedDkimDomain } = policy.authPolicy;
  if (requireSpf && !auth.spfPass) {
    return { ok: false, authenticatedDomain: fromDomain, reason: 'SPF verification did not pass' };
  }
  if (requireDkim && !auth.dkimPass) {
    return { ok: false, authenticatedDomain: fromDomain, reason: 'DKIM verification did not pass' };
  }
  if (requireDmarc && !auth.dmarcPass) {
    return { ok: false, authenticatedDomain: fromDomain, reason: 'DMARC verification did not pass' };
  }

  if (requireAlignedDkimDomain) {
    const dkimOk = auth.dkimDomain && policy.approvedDomains.includes(auth.dkimDomain);
    if (!dkimOk) {
      return {
        ok: false,
        authenticatedDomain: auth.dkimDomain || fromDomain,
        reason: `DKIM signing domain "${auth.dkimDomain || 'none'}" is not an exact match for ${policy.bankCode}`,
      };
    }
  }

  return {
    ok: true,
    authenticatedDomain: auth.dkimDomain || fromDomain,
    reason: null,
  };
}

/**
 * Deterministically parses Indian bank date/time strings (assumed IST +05:30 when
 * no explicit timezone offset is present) into ISO-8601 UTC. Returns null if unreliable.
 */
export function parseBankTimestampToIso(rawTs) {
  if (!rawTs || typeof rawTs !== 'string') return null;
  const cleaned = rawTs.trim().replace(/\s+/g, ' ');

  // ISO-8601 with timezone
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(cleaned)) {
    const isoCandidate = cleaned.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(cleaned)
      ? cleaned
      : `${cleaned.replace(' ', 'T')}+05:30`;
    const dt = new Date(isoCandidate);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  // DD-MM-YYYY HH:mm(:ss) [AM/PM] [IST] or DD/MM/YY
  const dmy = cleaned.match(
    /^(\d{2})[-\/](\d{2}|[A-Za-z]{3})[-\/](\d{2,4})(?:\s+(?:at\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?(?:\s*IST)?$/i
  );
  if (!dmy) return null;

  const day = Number.parseInt(dmy[1], 10);
  const rawMonth = dmy[2];
  const month = /^\d+$/.test(rawMonth)
    ? Number.parseInt(rawMonth, 10) - 1
    : MONTHS[rawMonth.toLowerCase()];
  if (month === undefined || month < 0 || month > 11) return null;

  let year = Number.parseInt(dmy[3], 10);
  if (year < 100) year += 2000;

  // Require time component for reliable 5-minute window verification
  if (dmy[4] === undefined || dmy[5] === undefined) return null;
  let hour = Number.parseInt(dmy[4], 10);
  const minute = Number.parseInt(dmy[5], 10);
  const second = dmy[6] ? Number.parseInt(dmy[6], 10) : 0;
  const ampm = dmy[7]?.toUpperCase();

  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;

  // Convert IST (+05:30) to UTC timestamp reliably
  const utcMs = Date.UTC(year, month, day, hour, minute, second) - 330 * 60 * 1000;
  const dt = new Date(utcMs);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

/**
 * Deterministic bank-specific email parser.
 * Never confirms a payment merely because an email says "Payment Received".
 */
export function parseBankEmailWithPolicy({ subject = '', text = '', html = '', policy }) {
  const combinedBody = [subject, text, stripHtml(html)].filter(Boolean).join('\n');

  const hasCredit = CREDIT_PATTERNS.some((re) => re.test(combinedBody));
  const hasDebit = DEBIT_PATTERNS.some((re) => re.test(combinedBody));

  let transactionDirection = 'UNKNOWN';
  if (hasCredit && !hasDebit) {
    transactionDirection = 'CREDIT';
  } else if (hasDebit && !hasCredit) {
    transactionDirection = 'DEBIT';
  }

  let amountPaise = null;
  for (const pattern of policy?.amountPatterns || []) {
    const match = combinedBody.match(pattern);
    if (match?.[1]) {
      const numeric = Number.parseFloat(match[1].replace(/,/g, ''));
      if (Number.isFinite(numeric) && numeric > 0) {
        amountPaise = Math.round(numeric * 100);
        break;
      }
    }
  }

  let utr = null;
  for (const pattern of policy?.utrPatterns || []) {
    const match = combinedBody.match(pattern);
    if (match?.[1]) {
      utr = match[1].trim().toUpperCase();
      break;
    }
  }

  let destinationAccount = null;
  for (const pattern of policy?.accountPatterns || []) {
    const match = combinedBody.match(pattern);
    if (match?.[1]) {
      destinationAccount = match[1].trim();
      break;
    }
  }

  let transactionTimestamp = null;
  for (const pattern of policy?.timestampPatterns || []) {
    const match = combinedBody.match(pattern);
    if (match?.[1]) {
      transactionTimestamp = parseBankTimestampToIso(match[1]);
      if (transactionTimestamp) break;
    }
  }

  // Exact Celebrare reference extraction; reject/flag if multiple conflicting refs exist
  const refMatches = Array.from(
    combinedBody.matchAll(new RegExp(CELEBRARE_REF_PATTERN.source, 'gi'))
  ).map((m) => m[1].toUpperCase());
  const uniqueRefs = [...new Set(refMatches)];
  const paymentReference = uniqueRefs.length === 1 ? uniqueRefs[0] : null;
  const referenceAmbiguous = uniqueRefs.length > 1;

  // Payer UPI ID (if explicitly labeled or present in UPI/<vpa> or from <vpa>)
  let payerUpiId = null;
  const labeledPayer = combinedBody.match(
    /(?:from\s+(?:vpa|upi(?:\s+id)?)|payer\s*(?:vpa|upi)?|by\s+vpa)\s*[:\-]?\s*([a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,})/i
  );
  if (labeledPayer?.[1]) {
    payerUpiId = labeledPayer[1].toLowerCase();
  } else {
    const allVpas = Array.from(combinedBody.matchAll(VPA_PATTERN)).map((m) => m[1].toLowerCase());
    if (allVpas.length === 1) {
      payerUpiId = allVpas[0];
    }
  }

  return {
    bankCode: policy?.bankCode || null,
    transactionDirection,
    amountPaise,
    utr,
    destinationAccount,
    paymentReference,
    referenceAmbiguous,
    payerUpiId,
    transactionTimestamp,
    excerpt: combinedBody.slice(0, 500),
  };
}
