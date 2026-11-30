import { store } from '../db/store.js';
import { createDownloadToken, isTrustedBankEmail } from '../utils/security.js';

/**
 * Processes an inbound bank transaction email forwarded by Cloudflare Email Workers
 * (or the development-only simulator when NODE_ENV !== 'production' and explicitly flagged).
 *
 * Enforces defense-in-depth:
 * - Never confirms a payment merely because an email says "Payment Received".
 * - Requires trusted Cloudflare Authentication-Results + exact bank domain allowlist + policyPassed.
 * - Requires explicit CREDIT direction, exact amount, exact reference, valid UTR,
 *   destination bank account match, and actual bank credit timestamp within the 5-minute window.
 * - Flags missing/ambiguous references or timestamps as MANUAL_REVIEW.
 */
export async function processBankEmailVerification(payload, { signatureValid, isSimulated = false }) {
  const {
    messageId,
    from = '',
    to = '',
    subject = '',
    bankCode = null,
    auth = {},
    extracted = {},
  } = payload || {};

  const {
    transactionDirection = 'UNKNOWN',
    amountPaise,
    utr,
    destinationAccount = null,
    paymentReference,
    referenceAmbiguous = false,
    payerUpiId = null,
    transactionTimestamp = null,
    excerpt,
  } = extracted;

  const senderCheck = isTrustedBankEmail({ from, auth });
  const workerPolicyOk = auth.policyPassed !== undefined ? Boolean(auth.policyPassed) : true;
  const senderTrusted = Boolean(senderCheck.trusted && workerPolicyOk && !auth.detectedSpoofedAuthHeader);

  let authFailureReason = null;
  if (!senderTrusted) {
    if (auth.detectedSpoofedAuthHeader) {
      authFailureReason = 'Detected forged/sender-supplied Authentication-Results header';
    } else if (auth.policyFailureReason) {
      authFailureReason = auth.policyFailureReason;
    } else {
      authFailureReason = `Untrusted sender or failed auth (domain=${senderCheck.domain || 'none'}, spf=${Boolean(auth.spfPass)}, dkim=${Boolean(auth.dkimPass)}, dmarc=${Boolean(auth.dmarcPass)})`;
    }
  }

  let downloadToken = null;
  if (senderTrusted && paymentReference && !referenceAmbiguous) {
    const existing = await store.getPaymentByReference(paymentReference).catch(() => null);
    if (existing) {
      downloadToken = createDownloadToken({
        paymentReference: existing.payment_reference,
        guestEmail: existing.guest_email,
      });
    }
  }

  const verificationSource = isSimulated
    ? `dev-simulator:${bankCode || senderCheck.domain || 'test'}`
    : `cloudflare-email-worker:${bankCode || senderCheck.domain || 'unknown'}`;

  return store.verifyBankPaymentAtomic({
    messageId: messageId || null,
    senderEmail: from || 'unknown',
    recipientEmail: to || null,
    subject: subject || null,
    utr: utr || null,
    amountPaise: Number.isInteger(amountPaise) ? amountPaise : null,
    paymentReference: paymentReference || null,
    spfPass: Boolean(auth?.spfPass),
    dkimPass: Boolean(auth?.dkimPass),
    dmarcPass: Boolean(auth?.dmarcPass),
    signatureValid: Boolean(signatureValid),
    senderTrusted,
    rawExcerpt: excerpt ? String(excerpt).slice(0, 500) : null,
    verificationSource,
    downloadToken,
    transactionDirection,
    destinationAccount,
    payerUpiId,
    transactionTimestamp,
    isSimulated: Boolean(isSimulated || payload?.isSimulated),
    referenceAmbiguous: Boolean(referenceAmbiguous),
    authFailureReason,
  });
}
