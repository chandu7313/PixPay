import { Router } from 'express';
import multer from 'multer';
import { eventController } from '../controllers/eventController.js';
import { AppError, asyncHandler } from '../middleware/validate.js';

export const eventsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 20,
  },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new AppError('Only image files are allowed', 400));
      return;
    }
    cb(null, true);
  },
});

eventsRouter.get('/', asyncHandler(eventController.list));
eventsRouter.get('/:slugOrId', asyncHandler(eventController.getOne));
eventsRouter.get('/:slugOrId/photos', asyncHandler(eventController.getPhotos));
eventsRouter.post('/', asyncHandler(eventController.create));
eventsRouter.patch('/:eventId', asyncHandler(eventController.update));
eventsRouter.post(
  '/:eventId/photos',
  upload.array('photos', 20),
  asyncHandler(eventController.uploadPhotos)
);
eventsRouter.patch('/:eventId/photos/:photoId', asyncHandler(eventController.updatePhoto));
