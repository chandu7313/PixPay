import crypto from 'node:crypto';
import QRCode from 'qrcode';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/;

export function isValidUpiId(upiId) {
  return typeof upiId === 'string' && UPI_REGEX.test(upiId.trim());
}

export function paiseToInrString(amountPaise) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('Amount in paise must be a positive integer');
  }
  return (amountPaise / 100).toFixed(2);
}

export function generatePaymentReference() {
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CEL-${token}`;
}

export function buildUpiIntentUri({ upiId, payeeName, amountPaise, paymentReference, note }) {
  const amount = paiseToInrString(amountPaise);
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: (payeeName || 'Celebrare Photographer').slice(0, 50),
    am: amount,
    cu: 'INR',
    tr: paymentReference,
    tn: note ? `${note} ${paymentReference}`.slice(0, 80) : `Celebrare ${paymentReference}`,
  });
  return `upi://pay?${params.toString()}`;
}

export async function generateUpiQrDataUrl(upiIntentUri) {
  return QRCode.toDataURL(upiIntentUri, {
    width: 320,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
