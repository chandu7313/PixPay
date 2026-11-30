import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findBankPolicyByDomain,
  resolveEnabledBanks,
} from '../src/bankPolicies.js';
import { processIncomingEmailMessage } from '../src/index.js';
import {
  evaluateBankAuthPolicy,
  extractTopHeaders,
  parseBankEmailWithPolicy,
  parseTrustedCloudflareAuth,
} from '../src/parser.js';

function buildMockMessage({ from, to, rawMime }) {
  const headers = new Map([
    ['from', from],
    ['to', to],
    ['subject', 'Bank Credit Alert'],
    ['message-id', `<msg-${Math.random().toString(36).slice(2)}@bank.test>`],
  ]);
  const rejected = [];
  return {
    from,
    to,
    headers,
    raw: rawMime,
    setReject: (reason) => rejected.push(reason),
    rejected,
  };
}

test('ignores sender-supplied Authentication-Results headers below external Received hops', () => {
  const forgedRaw = [
    'Received: from attacker.example (198.51.100.99) by mx.example',
    'Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=alerts@hdfcbank.net; dkim=pass header.d=alerts.hdfcbank.net; dmarc=pass',
    'From: alerts@hdfcbank.net',
    '',
    'Rs. 199.00 credited',
  ].join('\r\n');

  const ordered = extractTopHeaders(forgedRaw);
  const auth = parseTrustedCloudflareAuth(ordered);
  assert.equal(auth.trustedSource, false);
  assert.equal(auth.detectedSpoofedAuthHeader, true);
  assert.equal(auth.spfPass, false);
  assert.equal(auth.dkimPass, false);
});

test('real bank integrations are disabled by default until explicitly enabled', () => {
  const policies = resolveEnabledBanks('');
  assert.equal(policies.HDFC.enabled, false);
  assert.equal(policies.ICICI.enabled, false);
  assert.equal(policies.SBI.enabled, false);
  assert.equal(policies.AXIS.enabled, false);

  const policy = findBankPolicyByDomain('alerts.hdfcbank.net', policies);
  const check = evaluateBankAuthPolicy({
    senderFrom: 'alerts@hdfcbank.net',
    auth: {
      trustedSource: true,
      spfPass: true,
      dkimPass: true,
      dmarcPass: true,
      dkimDomain: 'alerts.hdfcbank.net',
    },
    policy,
  });
  assert.equal(check.ok, false);
  assert.match(check.reason, /disabled by default/i);
});

test('never confirms payment merely because body says "Payment Received" without CREDIT direction', () => {
  const policies = resolveEnabledBanks('HDFC');
  const extracted = parseBankEmailWithPolicy({
    subject: 'Payment Received Notice',
    text: 'Payment Received Rs. 199.00 for CEL-1234ABCD on 22-11-2026 18:30:00 IST UTR 401122334455',
    policy: policies.HDFC,
  });
  assert.equal(extracted.transactionDirection, 'UNKNOWN');
});

test('extracts all 7 required transaction fields and forwards signed payload when HDFC is enabled', async () => {
  const rawMime = [
    'Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom=alerts@hdfcbank.net; dkim=pass header.d=alerts.hdfcbank.net; dmarc=pass header.from=hdfcbank.net',
    'Received: from mail.hdfcbank.net by mx.cloudflare.net',
    'From: alerts@hdfcbank.net',
    'To: alerts+aarav@celebrare.app',
    'Subject: HDFC Bank: Credit Alert for A/c XX4821',
    '',
    'Dear Customer, Rs. 398.00 has been credited to your A/c XX4821 on 22-11-2026 18:45:10 IST via UPI from VPA guest.pay@okaxis. UPI Ref: 512345678901. Remarks: CEL-AB12CD34.',
  ].join('\r\n');

  const originalFetch = globalThis.fetch;
  let capturedRequest = null;
  globalThis.fetch = async (url, init) => {
    capturedRequest = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ verified: true, outcome: 'SUCCESS' }), { status: 200 });
  };

  try {
    const message = buildMockMessage({
      from: 'alerts@hdfcbank.net',
      to: 'alerts+aarav@celebrare.app',
      rawMime,
    });

    const res = await processIncomingEmailMessage(message, {
      BACKEND_WEBHOOK_URL: 'https://api.celebrare.app',
      WEBHOOK_SHARED_SECRET: 'test-secret-123',
      CLOUDFLARE_AUTHSERV_IDS: 'mx.cloudflare.net',
      ENABLED_BANKS: 'HDFC',
    });

    assert.equal(res.forwarded, true);
    assert.equal(res.authCheck.ok, true);
    assert.equal(capturedRequest.body.isSimulated, false);
    assert.equal(capturedRequest.body.extracted.transactionDirection, 'CREDIT');
    assert.equal(capturedRequest.body.extracted.amountPaise, 39800);
    assert.equal(capturedRequest.body.extracted.utr, '512345678901');
    assert.equal(capturedRequest.body.extracted.destinationAccount, '4821');
    assert.equal(capturedRequest.body.extracted.paymentReference, 'CEL-AB12CD34');
    assert.equal(capturedRequest.body.extracted.payerUpiId, 'guest.pay@okaxis');
    assert.equal(
      capturedRequest.body.extracted.transactionTimestamp,
      '2026-11-22T13:15:10.000Z'
    );
    assert.ok(capturedRequest.init.headers['x-celebrare-signature']);
    assert.ok(capturedRequest.init.headers['x-celebrare-timestamp']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
