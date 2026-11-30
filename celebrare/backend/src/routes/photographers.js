import { Router } from 'express';
import { photographerController } from '../controllers/photographerController.js';
import { asyncHandler } from '../middleware/validate.js';

export const photographersRouter = Router();

photographersRouter.get('/', asyncHandler(photographerController.list));
photographersRouter.get('/:id', asyncHandler(photographerController.getOne));
photographersRouter.get('/:id/events', asyncHandler(photographerController.listEvents));
photographersRouter.post('/', asyncHandler(photographerController.register));
photographersRouter.patch('/:id', asyncHandler(photographerController.updateProfile));
photographersRouter.put('/:id/upi', asyncHandler(photographerController.saveUpiDetails));
photographersRouter.post('/:id/bank-accounts', asyncHandler(photographerController.saveUpiDetails));
