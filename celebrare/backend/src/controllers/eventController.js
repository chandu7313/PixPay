import { eventService } from '../services/eventService.js';

export const eventController = {
  async list(req, res) {
    const { photographerId } = req.query;
    const events = await eventService.list({
      photographerId: photographerId ? String(photographerId) : undefined,
    });
    res.json({ events });
  },

  async getOne(req, res) {
    const event = await eventService.getEventWithPhotos(req.params.slugOrId);
    res.json({ event });
  },

  async getPhotos(req, res) {
    const event = await eventService.getEventWithPhotos(req.params.slugOrId);
    res.json({
      event: {
        id: event.id,
        title: event.title,
        slug: event.slug,
        price_per_photo_paise: event.price_per_photo_paise,
        photographer: event.photographer,
      },
      photographs: event.photographs,
    });
  },

  async create(req, res) {
    const event = await eventService.create(req.body);
    res.status(201).json({ event });
  },

  async update(req, res) {
    const event = await eventService.update(req.params.eventId, req.body);
    res.json({ event });
  },

  async uploadPhotos(req, res) {
    const photographs = await eventService.uploadPhotos(
      req.params.eventId,
      req.files,
      req.body
    );
    res.status(201).json({ photographs });
  },

  async updatePhoto(req, res) {
    const photograph = await eventService.updatePhoto(
      req.params.eventId,
      req.params.photoId,
      req.body
    );
    res.json({ photograph });
  },
};
