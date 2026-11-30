import { Router } from 'express';
import { downloadController } from '../controllers/downloadController.js';
import { asyncHandler } from '../middleware/validate.js';

export const downloadsRouter = Router();

downloadsRouter.get('/:paymentReference/:photoId', asyncHandler(downloadController.downloadOriginal));
