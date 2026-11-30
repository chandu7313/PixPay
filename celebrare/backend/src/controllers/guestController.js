import { store } from '../db/store.js';
import { assertEmail, assertNonEmptyString } from '../middleware/validate.js';
import { paymentService } from '../services/paymentService.js';

export const guestController = {
  async upsertGuest(req, res) {
    const fullName = assertNonEmptyString(req.body?.fullName, 'fullName');
    const email = assertEmail(req.body?.email, 'email');
    const guest = await store.upsertGuest({
      fullName,
      email,
      phone: req.body?.phone?.trim(),
    });
    res.status(201).json({ guest });
  },

  async calculateQuote(req, res) {
    const { eventId, photoIds } = req.body || {};
    const quote = await paymentService.calculateSelectionQuote({ eventId, photoIds });
    res.json({
      quote: {
        eventId: quote.event.id,
        eventTitle: quote.event.title,
        photographerName: quote.event.photographer?.studio_name || quote.event.photographer?.full_name,
        photoCount: quote.items.length,
        amountPaise: quote.amountPaise,
        amountInr: quote.amountInr,
        currency: 'INR',
        items: quote.items,
      },
    });
  },
};
