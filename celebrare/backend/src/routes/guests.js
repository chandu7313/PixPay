import { Router } from 'express';
import { guestController } from '../controllers/guestController.js';
import { asyncHandler } from '../middleware/validate.js';

export const guestsRouter = Router();

guestsRouter.post('/', asyncHandler(guestController.upsertGuest));
guestsRouter.post('/checkout/quote', asyncHandler(guestController.calculateQuote));
