import crypto from 'node:crypto';
import {
  extractEmailDomain,
  findBankPolicyByDomain,
  resolveEnabledBanks,
} from '../../../cloudflare-email-worker/src/bankPolicies.js';
import {
  evaluateBankAuthPolicy,
  extractTopHeaders,
  parseBankEmailWithPolicy,
  parseTrustedCloudflareAuth,
} from '../../../cloudflare-email-worker/src/parser.js';
import { config } from '../config/env.js';
import { store } from '../db/store.js';
import { AppError } from '../middleware/validate.js';
import { processBankEmailVerification } from '../services/verificationService.js';
import { signWebhookPayload, verifyWebhookSignature } from '../utils/security.js';
import { paiseToInrString } from '../utils/upi.js';

function formatIstTimestamp(dateObj) {
  const istMs = dateObj.getTime() + 330 * 60 * 1000;
  const d = new Date(istMs);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss} IST`;
}

function inferBankSenderForAccount(bankAccount) {
  const bankName = String(bankAccount?.bank_name || '').toLowerCase();
  if (bankName.includes('icici')) return { sender: 'alerts@icicibank.com', label: 'ICICI Bank' };
  if (bankName.includes('axis')) return { sender: 'alerts@axisbank.com', label: 'Axis Bank' };
  if (bankName.includes('sbi') || bankName.includes('state bank')) {
    return { sender: 'alerts@sbi.co.in', label: 'SBI' };
  }
  return { sender: 'alerts@hdfcbank.net', label: 'HDFC Bank' };
}

export const webhookController = {
  async listLogs(_req, res) {
    const logs = await store.listBankTransactions();
    res.json({ logs });
  },

  async handleEmailPayment(req, res) {
    const timestamp = req.header('x-celebrare-timestamp');
    const signature = req.header('x-celebrare-signature');
    const rawBody = req.rawBody || JSON.stringify(req.body);

    const sigCheck = verifyWebhookSignature({
      secret: config.webhookSharedSecret,
      timestamp,
      signature,
      rawBody,
    });

    if (!sigCheck.valid) {
      throw new AppError(`Unauthorized webhook request: ${sigCheck.reason}`, 401);
    }

    // Production endpoint never treats payload as simulated
    const result = await processBankEmailVerification(req.body, {
      signatureValid: true,
      isSimulated: false,
    });
    res.status(result.statusCode).json(result);
  },

  /**
   * Development-only bank email simulator supporting the 4 test scenarios:
   *   1. VALID          — authentic bank credit alert within 5-minute window
   *   2. UNTRUSTED      — fake/spoofed bank email or sender-forged Authentication-Results
   *   3. DUPLICATE_UTR  — valid-looking alert reusing an already redeemed UTR
   *   4. LATE_PAYMENT   — valid alert whose bank credit timestamp is after 5-min expiry
   *
   * Passes through the exact same parser + HMAC + verification service used by real emails
   * and marks every audit row `is_simulated = true`.
   */
  async simulateBankEmail(req, res) {
    if (config.nodeEnv === 'production') {
      throw new AppError('Bank email simulator is disabled in production', 404);
    }

    const {
      scenario = 'CUSTOM',
      paymentReference,
      amountPaise,
      utr,
      senderEmail,
      recipientEmail,
      transactionTimestamp,
      accountLast4 = '4821',
      payerUpiId = 'guest.upi@okaxis',
      spoofedAuthHeader = false,
      spfPass = true,
      dkimPass = true,
      dmarcPass = true,
    } = req.body || {};

    if (!paymentReference) {
      throw new AppError('paymentReference is required', 400);
    }

    const payment = await store.getPaymentByReference(paymentReference);
    if (!payment) {
      throw new AppError(`Payment request ${paymentReference} not found`, 404);
    }

    const photographer = await store.getPhotographerById(payment.photographer_id);
    const expectedRecipient =
      recipientEmail ||
      photographer?.bank_alert_email ||
      'alerts@payments.celebrare.app';
    const expectedLast4 = photographer?.bank_account?.account_last4 || accountLast4;

    const resolvedAmountPaise = Number.isInteger(Number(amountPaise))
      ? Number(amountPaise)
      : payment.amount_paise;
    const resolvedUtr = String(
      utr || Math.floor(500000000000 + Math.random() * 499999999999)
    )
      .trim()
      .toUpperCase();

    const scenarioUpper = String(scenario).toUpperCase();

    const inferredBank = inferBankSenderForAccount(photographer?.bank_account);
    let resolvedFrom = senderEmail || inferredBank.sender;
    let resolvedSpf = Boolean(spfPass);
    let resolvedDkim = Boolean(dkimPass);
    let resolvedDmarc = Boolean(dmarcPass);
    let resolvedTxTime = transactionTimestamp
      ? new Date(transactionTimestamp)
      : new Date(new Date(payment.created_at).getTime() + 45 * 1000);
    let includeSpoofedHeader = Boolean(spoofedAuthHeader);

    if (scenarioUpper === 'UNTRUSTED') {
      resolvedFrom = senderEmail || 'alerts@fake-bank-verify.com';
      resolvedSpf = false;
      resolvedDkim = false;
      resolvedDmarc = false;
      includeSpoofedHeader = true;
    } else if (scenarioUpper === 'LATE_PAYMENT') {
      // 6 minutes after creation (1 minute past 5-minute expiry)
      resolvedTxTime = new Date(new Date(payment.expires_at).getTime() + 60 * 1000);
    }

    const amountInr = paiseToInrString(resolvedAmountPaise);
    const istString = formatIstTimestamp(resolvedTxTime);
    const subject = `${inferredBank.label}: Credit Alert for A/c XX${expectedLast4}`;
    const bodyText = `Dear Customer, Rs.${amountInr} has been credited to your A/c XX${expectedLast4} on ${istString} via UPI from VPA ${payerUpiId}. UPI Ref: ${resolvedUtr}. Remarks: ${payment.payment_reference}.`;

    const fromDomain = extractEmailDomain(resolvedFrom);
    const authParts = [
      'mx.cloudflare.net',
      `spf=${resolvedSpf ? 'pass' : 'fail'} smtp.mailfrom=${resolvedFrom}`,
      `dkim=${resolvedDkim ? 'pass' : 'fail'} header.d=${fromDomain}`,
      `dmarc=${resolvedDmarc ? 'pass' : 'fail'} header.from=${fromDomain}`,
    ].join('; ');

    // Build realistic raw MIME email so the simulator exercises the exact Worker parser
    const rawHeaders = includeSpoofedHeader
      ? [
          `Authentication-Results: mx.cloudflare.net; spf=fail; dkim=fail; dmarc=fail`,
          `Received: from mail.untrusted.example (198.51.100.77) by mx.cloudflare.net`,
          `Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass header.d=${inferredBank.sender.split('@')[1]}; dmarc=pass`,
        ]
      : [
          `Authentication-Results: ${authParts}`,
          `Received: from mail.${fromDomain} by mx.cloudflare.net`,
        ];

    const rawMime = [
      ...rawHeaders,
      `From: ${resolvedFrom}`,
      `To: ${expectedRecipient}`,
      `Subject: ${subject}`,
      `Message-ID: <sim-${crypto.randomUUID()}@celebrare.local>`,
      ``,
      bodyText,
    ].join('\r\n');

    const orderedHeaders = extractTopHeaders(rawMime);
    const auth = parseTrustedCloudflareAuth(orderedHeaders, ['mx.cloudflare.net', 'cloudflare']);

    // Enable supported bank parsers strictly inside the dev-only simulator
    const policies = resolveEnabledBanks('HDFC,ICICI,SBI,AXIS');
    const policy = findBankPolicyByDomain(auth.dkimDomain || fromDomain, policies);
    const authCheck = evaluateBankAuthPolicy({ senderFrom: resolvedFrom, auth, policy });

    const extracted = parseBankEmailWithPolicy({
      subject,
      text: bodyText,
      html: '',
      policy: policy || policies.HDFC,
    });

    const payload = {
      messageId: `sim-${crypto.randomUUID()}@celebrare.local`,
      from: resolvedFrom,
      to: expectedRecipient,
      subject,
      receivedAt: new Date().toISOString(),
      isSimulated: true,
      bankCode: policy?.bankCode || null,
      auth: {
        ...auth,
        policyPassed: authCheck.ok,
        policyFailureReason: authCheck.reason,
        authenticatedDomain: authCheck.authenticatedDomain,
      },
      extracted,
    };

    const rawBody = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = signWebhookPayload(config.webhookSharedSecret, timestamp, rawBody);
    const sigCheck = verifyWebhookSignature({
      secret: config.webhookSharedSecret,
      timestamp,
      signature,
      rawBody,
    });

    const result = await processBankEmailVerification(payload, {
      signatureValid: sigCheck.valid,
      isSimulated: true,
    });

    res.status(result.statusCode).json({
      simulated: true,
      scenario: scenarioUpper,
      is_simulated: true,
      parsed: extracted,
      ...result,
    });
  },
};
