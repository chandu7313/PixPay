import crypto from 'node:crypto';
import { config } from '../config/env.js';

export function signWebhookPayload(secret, timestamp, rawBody) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

export function verifyWebhookSignature({ secret, timestamp, signature, rawBody }) {
  if (!timestamp || !signature || !rawBody) {
    return { valid: false, reason: 'Missing signature headers or payload' };
  }

  const tsSeconds = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsSeconds)) {
    return { valid: false, reason: 'Invalid timestamp header' };
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - tsSeconds);
  if (ageSeconds > 300) {
    return { valid: false, reason: 'Webhook timestamp outside 5-minute tolerance' };
  }

  const expected = signWebhookPayload(secret, timestamp, rawBody);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: 'Invalid webhook signature' };
  }

  const valid = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return valid ? { valid: true } : { valid: false, reason: 'Webhook signature mismatch' };
}

export function isTrustedBankEmail({ from = '', auth = {} }) {
  const emailMatch = String(from).toLowerCase().match(/@([a-z0-9.-]+)>?$/);
  const domain = emailMatch?.[1] || '';

  // Exact bank domain allowlist match (no loose subdomain wildcards)
  const domainTrusted = config.trustedBankDomains.includes(domain);

  const authPassed = Boolean(auth?.spfPass && auth?.dkimPass && auth?.dmarcPass);
  return {
    trusted: domainTrusted && authPassed,
    domain,
    domainTrusted,
    authPassed,
  };
}

export function createDownloadToken({ paymentReference, guestEmail }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ ref: paymentReference, email: guestEmail.toLowerCase(), iat: issuedAt })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', config.appSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyDownloadToken(token, expectedReference) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'Missing or malformed download token' };
  }

  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', config.appSecret)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid download token signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.ref !== expectedReference) {
      return { valid: false, reason: 'Token does not match payment reference' };
    }
    return { valid: true, claims: parsed };
  } catch {
    return { valid: false, reason: 'Corrupt download token payload' };
  }
}
