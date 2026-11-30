import { Router } from 'express';
import { paymentController } from '../controllers/paymentController.js';
import { asyncHandler } from '../middleware/validate.js';

export const paymentsRouter = Router();

paymentsRouter.get('/', asyncHandler(paymentController.list));
paymentsRouter.post('/', asyncHandler(paymentController.create));
paymentsRouter.get('/:paymentReference', asyncHandler(paymentController.getByReference));
