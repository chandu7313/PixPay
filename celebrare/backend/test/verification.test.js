import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { config } from '../src/config/env.js';
import { signWebhookPayload } from '../src/utils/security.js';

async function withServer(fn) {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

test('Independent photographers, seed data, and cross-event photo isolation', async () => {
  await withServer(async (base) => {
    const { photographers } = await fetch(`${base}/photographers`).then((r) => r.json());
    assert.equal(photographers.length, 2);

    const asha = photographers.find((p) => p.studio_name === 'Asha Photography');
    const metro = photographers.find((p) => p.studio_name === 'Metro Lens');
    assert.ok(asha);
    assert.ok(metro);
    assert.equal(asha.upi_id, 'asha@okicici');
    assert.equal(metro.upi_id, 'metrolens@okaxis');
    assert.equal(asha.bank_alert_email, 'alerts+asha@celebrare.app');
    assert.equal(metro.bank_alert_email, 'alerts+metrolens@celebrare.app');

    const navratri = (await fetch(`${base}/events/navratri-celebration-2026`).then((r) => r.json())).event;
    const marathon = (await fetch(`${base}/events/city-marathon-2026`).then((r) => r.json())).event;
    assert.equal(navratri.title, 'Navratri Celebration 2026');
    assert.equal(marathon.title, 'City Marathon 2026');

    // Attempt to include Metro Lens photo inside Asha Photography checkout -> blocked (400)
    const crossEventAttempt = await fetch(`${base}/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        eventId: navratri.id,
        guestName: 'Cross Check',
        guestEmail: 'cross@example.com',
        photoIds: [navratri.photographs[0].id, marathon.photographs[0].id],
      }),
    });
    assert.equal(crossEventAttempt.status, 400);
  });
});

test('Test 1: Successful payment unlocks exactly the 3 selected photographs', async () => {
  await withServer(async (base) => {
    const navratri = (await fetch(`${base}/events/navratri-celebration-2026`).then((r) => r.json())).event;
    const selectedThree = navratri.photographs.slice(0, 3); // 19900 + 19900 + 24900 = 64700
    const unselectedPhoto = navratri.photographs[3];

    const createRes = await fetch(`${base}/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        eventId: navratri.id,
        guestName: 'Diya Patel',
        guestEmail: 'diya@example.com',
        photoIds: selectedThree.map((p) => p.id),
      }),
    });
    assert.equal(createRes.status, 201);
    const { payment } = await createRes.json();

    assert.equal(payment.status, 'PENDING');
    assert.equal(payment.amount_paise, 64700);
    assert.equal(payment.upi_id, 'asha@okicici');
    assert.ok(payment.upi_intent_uri.includes('pa=asha%40okicici'));
    assert.ok(payment.upi_intent_uri.includes('am=647.00'));
    assert.equal(new Date(payment.expires_at).getTime() - new Date(payment.created_at).getTime(), 300000);

    // Private photo download blocked before verification
    const lockedDl = await fetch(`${base}/downloads/${payment.payment_reference}/${selectedThree[0].id}`);
    assert.equal(lockedDl.status, 403);

    // Confirm via valid simulated bank credit email (ICICI Bank for Asha)
    const simRes = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'VALID',
        paymentReference: payment.payment_reference,
        utr: '711111111111',
      }),
    });
    assert.equal(simRes.status, 200);
    const simData = await simRes.json();
    assert.equal(simData.outcome, 'SUCCESS');
    assert.equal(simData.is_simulated, true);

    const statusData = (await fetch(`${base}/payments/${payment.payment_reference}`).then((r) => r.json())).payment;
    assert.equal(statusData.status, 'SUCCESS');
    assert.equal(statusData.authorized_downloads.length, 3);
    assert.deepEqual(
      statusData.authorized_downloads.map((d) => d.photograph_id).sort(),
      selectedThree.map((p) => p.id).sort()
    );

    // Unselected 4th photograph remains strictly unauthorized
    const unauthDl = await fetch(
      `${base}/downloads/${payment.payment_reference}/${unselectedPhoto.id}?token=${encodeURIComponent(statusData.download_token)}`
    );
    assert.equal(unauthDl.status, 403);
  });
});

test('Test 2: Untrusted sender and incorrect amount reject transaction & keep photos locked', async () => {
  await withServer(async (base) => {
    const marathon = (await fetch(`${base}/events/city-marathon-2026`).then((r) => r.json())).event;

    // 2a: Untrusted sender
    const p1 = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: marathon.id,
          guestName: 'Arjun',
          guestEmail: 'arjun@example.com',
          photoIds: [marathon.photographs[0].id],
        }),
      }).then((r) => r.json())
    ).payment;
    assert.equal(p1.upi_id, 'metrolens@okaxis');

    const untrustedRes = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'UNTRUSTED',
        paymentReference: p1.payment_reference,
        utr: '722222222221',
      }),
    });
    assert.equal(untrustedRes.status, 403);
    const s1 = (await fetch(`${base}/payments/${p1.payment_reference}`).then((r) => r.json())).payment;
    assert.equal(s1.status, 'REJECTED');
    assert.equal(s1.authorized_downloads.length, 0);

    // 2b: Incorrect amount
    const p2 = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: marathon.id,
          guestName: 'Arjun',
          guestEmail: 'arjun@example.com',
          photoIds: [marathon.photographs[0].id],
        }),
      }).then((r) => r.json())
    ).payment;

    const wrongAmtRes = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'VALID',
        paymentReference: p2.payment_reference,
        amountPaise: 5000,
        utr: '722222222222',
      }),
    });
    assert.equal(wrongAmtRes.status, 422);
    const s2 = (await fetch(`${base}/payments/${p2.payment_reference}`).then((r) => r.json())).payment;
    assert.equal(s2.status, 'REJECTED');
    assert.equal(s2.authorized_downloads.length, 0);
  });
});

test('Test 3: Duplicate UTR succeeds once and rejects second attempt without extra entitlement', async () => {
  await withServer(async (base) => {
    const marathon = (await fetch(`${base}/events/city-marathon-2026`).then((r) => r.json())).event;

    const first = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: marathon.id,
          guestName: 'Runner One',
          guestEmail: 'runner1@example.com',
          photoIds: [marathon.photographs[0].id],
        }),
      }).then((r) => r.json())
    ).payment;

    const second = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: marathon.id,
          guestName: 'Runner Two',
          guestEmail: 'runner2@example.com',
          photoIds: [marathon.photographs[1].id],
        }),
      }).then((r) => r.json())
    ).payment;

    assert.notEqual(first.payment_reference, second.payment_reference);

    const ok = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'VALID',
        paymentReference: first.payment_reference,
        utr: '733333333333',
      }),
    });
    assert.equal(ok.status, 200);

    const dup = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'DUPLICATE_UTR',
        paymentReference: second.payment_reference,
        utr: '733333333333',
      }),
    });
    assert.equal(dup.status, 409);

    const secondState = (await fetch(`${base}/payments/${second.payment_reference}`).then((r) => r.json())).payment;
    assert.equal(secondState.status, 'DUPLICATE');
    assert.equal(secondState.entitlements.length, 0);
    assert.equal(secondState.authorized_downloads.length, 0);
  });
});

test('Test 4: Late payment after 5 minutes records LATE_PAYMENT and keeps photos locked', async () => {
  await withServer(async (base) => {
    const marathon = (await fetch(`${base}/events/city-marathon-2026`).then((r) => r.json())).event;
    const lateReq = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: marathon.id,
          guestName: 'Late Runner',
          guestEmail: 'late@example.com',
          photoIds: [marathon.photographs[2].id],
        }),
      }).then((r) => r.json())
    ).payment;

    const lateRes = await fetch(`${base}/webhooks/simulate-bank-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scenario: 'LATE_PAYMENT',
        paymentReference: lateReq.payment_reference,
        utr: '744444444444',
      }),
    });
    assert.equal(lateRes.status, 410);
    const lateBody = await lateRes.json();
    assert.equal(lateBody.outcome, 'LATE_PAYMENT');

    const state = (await fetch(`${base}/payments/${lateReq.payment_reference}`).then((r) => r.json())).payment;
    assert.equal(state.status, 'LATE_PAYMENT');
    assert.equal(state.entitlements.length, 0);
    assert.equal(state.authorized_downloads.length, 0);
  });
});

test('Manual review and DEBIT protection on production email-payment webhook', async () => {
  await withServer(async (base) => {
    const navratri = (await fetch(`${base}/events/navratri-celebration-2026`).then((r) => r.json())).event;
    const req1 = (
      await fetch(`${base}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: navratri.id,
          guestName: 'Manual Check',
          guestEmail: 'manual@example.com',
          photoIds: [navratri.photographs[0].id],
        }),
      }).then((r) => r.json())
    ).payment;

    const payload = {
      messageId: `real-missing-ts-${Date.now()}@icicibank.com`,
      from: 'alerts@icicibank.com',
      to: 'alerts+asha@celebrare.app',
      subject: 'ICICI Credit Alert',
      isSimulated: false,
      bankCode: 'ICICI',
      auth: {
        trustedSource: true,
        spfPass: true,
        dkimPass: true,
        dmarcPass: true,
        policyPassed: true,
      },
      extracted: {
        transactionDirection: 'CREDIT',
        amountPaise: req1.amount_paise,
        utr: '755555555555',
        destinationAccount: '4821',
        paymentReference: req1.payment_reference,
        transactionTimestamp: null,
      },
    };

    const rawBody = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000).toString();
    const sig = signWebhookPayload(config.webhookSharedSecret, ts, rawBody);

    const res = await fetch(`${base}/webhooks/email-payment`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-celebrare-timestamp': ts,
        'x-celebrare-signature': sig,
      },
      body: rawBody,
    });
    assert.equal(res.status, 202);
    assert.equal((await res.json()).outcome, 'MANUAL_REVIEW');
  });
});
