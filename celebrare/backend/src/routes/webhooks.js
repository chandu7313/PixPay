import { Router } from 'express';
import { webhookController } from '../controllers/webhookController.js';
import { asyncHandler } from '../middleware/validate.js';

export const webhooksRouter = Router();

webhooksRouter.get('/logs', asyncHandler(webhookController.listLogs));
webhooksRouter.post('/email-payment', asyncHandler(webhookController.handleEmailPayment));
webhooksRouter.post('/simulate-bank-email', asyncHandler(webhookController.simulateBankEmail));
