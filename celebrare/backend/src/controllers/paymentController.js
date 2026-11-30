import { paymentService } from '../services/paymentService.js';

export const paymentController = {
  async list(req, res) {
    const { photographerId } = req.query;
    const payments = await paymentService.listPayments({
      photographerId: photographerId ? String(photographerId) : undefined,
    });
    res.json({ payments });
  },

  async create(req, res) {
    const payment = await paymentService.createPaymentRequest(req.body || {});
    res.status(201).json({ payment });
  },

  async getByReference(req, res) {
    const payment = await paymentService.getPaymentDetails(req.params.paymentReference);
    res.json({ payment });
  },
};
