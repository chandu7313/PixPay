import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { store } from '../db/store.js';
import { AppError, assertEmail, assertNonEmptyString } from '../middleware/validate.js';
import {
  buildUpiIntentUri,
  generatePaymentReference,
  generateUpiQrDataUrl,
  paiseToInrString,
} from '../utils/upi.js';

// Exactly 5 minutes (300 seconds) validity per specification
const PAYMENT_VALIDITY_MS = 5 * 60 * 1000;

export const paymentService = {
  async calculateSelectionQuote({ eventId, photoIds }) {
    if (!eventId) throw new AppError('eventId is required', 400);
    if (!Array.isArray(photoIds) || photoIds.length === 0) {
      throw new AppError('Select at least one photograph', 400);
    }

    const uniquePhotoIds = [...new Set(photoIds.map(String))];
    const event = await store.getEventWithPhotos(eventId);
    if (!event || !event.photographer) {
      throw new AppError('Event or photographer not found', 404);
    }

    const matchedPhotos = await store.getPhotosByIds(event.id, uniquePhotoIds);
    if (matchedPhotos.length !== uniquePhotoIds.length) {
      throw new AppError('One or more selected photographs do not belong to this event', 400);
    }

    const items = matchedPhotos.map((ph) => ({
      photographId: ph.id,
      title: ph.title,
      fileName: ph.file_name,
      previewUrl: ph.preview_url,
      pricePaise: ph.price_paise ?? event.price_per_photo_paise,
    }));

    const amountPaise = items.reduce((sum, item) => sum + item.pricePaise, 0);

    return {
      event,
      uniquePhotoIds,
      matchedPhotos,
      items,
      amountPaise,
      amountInr: paiseToInrString(amountPaise),
    };
  },

  async createPaymentRequest({ eventId, guestName, guestEmail, guestPhone, photoIds }) {
    const cleanGuestName = assertNonEmptyString(guestName, 'guestName');
    const cleanGuestEmail = assertEmail(guestEmail, 'guestEmail');

    const quote = await this.calculateSelectionQuote({ eventId, photoIds });
    const { event, uniquePhotoIds, matchedPhotos, amountPaise } = quote;

    const bankAccountId = event.bank_account_id || event.bank_account?.id;
    const upiId = event.bank_account?.upi_id || event.photographer.upi_id;
    if (!bankAccountId || !upiId) {
      throw new AppError('Photographer has no registered UPI bank account', 400);
    }

    const guest = await store.upsertGuest({
      fullName: cleanGuestName,
      email: cleanGuestEmail,
      phone: guestPhone?.trim(),
    });

    const requestId = crypto.randomUUID();
    const paymentReference = generatePaymentReference();
    const createdAtMs = Date.now();
    const createdAt = new Date(createdAtMs).toISOString();
    const expiresAt = new Date(createdAtMs + PAYMENT_VALIDITY_MS).toISOString();

    const upiIntentUri = buildUpiIntentUri({
      upiId,
      payeeName: event.photographer.studio_name || event.photographer.full_name,
      amountPaise,
      paymentReference,
      note: event.title,
    });

    const payment = await store.createPaymentRequest({
      id: requestId,
      paymentReference,
      photographerId: event.photographer.id,
      bankAccountId,
      eventId: event.id,
      guestId: guest.id,
      selectedPhotoIds: uniquePhotoIds,
      upiId,
      amountPaise,
      upiIntentUri,
      createdAt,
      expiresAt,
    });

    const qrCodeDataUrl = await generateUpiQrDataUrl(upiIntentUri);

    return {
      ...payment,
      guest_name: guest.full_name,
      guest_email: guest.email,
      amount_inr: paiseToInrString(payment.amount_paise),
      qr_code_data_url: qrCodeDataUrl,
      validity_seconds: config.paymentExpirySeconds || 300,
      photographer: {
        id: event.photographer.id,
        full_name: event.photographer.full_name,
        studio_name: event.photographer.studio_name,
        upi_id: upiId,
      },
      event: {
        id: event.id,
        title: event.title,
        slug: event.slug,
      },
      photographs: matchedPhotos.map((ph) => ({
        id: ph.id,
        title: ph.title,
        file_name: ph.file_name,
        preview_url: ph.preview_url,
        price_paise: ph.price_paise ?? event.price_per_photo_paise,
      })),
    };
  },

  async listPayments({ photographerId } = {}) {
    return store.listPayments({ photographerId });
  },

  async getPaymentDetails(paymentReference) {
    const payment = await store.getPaymentByReference(paymentReference);
    if (!payment) throw new AppError('Payment request not found', 404);

    const qrCodeDataUrl = await generateUpiQrDataUrl(payment.upi_intent_uri);
    const isSuccess = payment.status === 'SUCCESS';

    const authorizedDownloads = isSuccess
      ? (payment.entitlements || [])
          .map((ent) => {
            const ph = (payment.photographs || []).find((p) => p.id === ent.photo_id);
            if (!ph) return null;
            return {
              photograph_id: ph.id,
              title: ph.title,
              file_name: ph.file_name,
              download_url: `/api/downloads/${payment.payment_reference}/${ph.id}?token=${encodeURIComponent(payment.download_token)}`,
            };
          })
          .filter(Boolean)
      : [];

    return {
      ...payment,
      amount_inr: paiseToInrString(payment.amount_paise),
      qr_code_data_url: qrCodeDataUrl,
      authorized_downloads: authorizedDownloads,
    };
  },
};
