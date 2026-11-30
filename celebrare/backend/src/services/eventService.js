import { store } from '../db/store.js';
import { AppError, assertNonEmptyString, assertPositiveInt } from '../middleware/validate.js';

function toSlug(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const eventService = {
  async list({ photographerId } = {}) {
    return store.listEvents({ photographerId });
  },

  async getEventWithPhotos(slugOrId) {
    const event = await store.getEventWithPhotos(slugOrId);
    if (!event) throw new AppError('Event not found', 404);
    return event;
  },

  async create(input) {
    const photographerId = assertNonEmptyString(input?.photographerId, 'photographerId');
    const title = assertNonEmptyString(input?.title, 'title');
    const eventDate = assertNonEmptyString(input?.eventDate, 'eventDate');
    const pricePerPhotoPaise = assertPositiveInt(input?.pricePerPhotoPaise, 'pricePerPhotoPaise');

    const photographer = await store.getPhotographerById(photographerId);
    if (!photographer) throw new AppError('Photographer not found', 404);
    if (!photographer.bank_account?.id) {
      throw new AppError('Photographer must register a UPI bank account before creating events', 400);
    }

    const slug = toSlug(input?.slug || `${title}-${eventDate.slice(0, 4)}`);
    if (!slug) throw new AppError('Could not derive a valid event slug', 400);

    return store.createEvent({
      photographerId,
      bankAccountId: photographer.bank_account.id,
      title,
      slug,
      description: input?.description?.trim(),
      location: input?.location?.trim(),
      eventDate,
      pricePerPhotoPaise,
      coverPreviewUrl: input?.coverPreviewUrl?.trim(),
    });
  },

  async update(eventId, input) {
    const updates = {};
    if (input?.title !== undefined) updates.title = assertNonEmptyString(input.title, 'title');
    if (input?.location !== undefined) updates.location = String(input.location).trim();
    if (input?.description !== undefined) updates.description = String(input.description).trim();
    if (input?.eventDate !== undefined) updates.event_date = String(input.eventDate);
    if (input?.isPublished !== undefined) updates.is_published = Boolean(input.isPublished);
    if (input?.pricePerPhotoPaise !== undefined) {
      updates.price_per_photo_paise = assertPositiveInt(
        input.pricePerPhotoPaise,
        'pricePerPhotoPaise'
      );
    }

    const updated = await store.updateEvent(eventId, updates);
    if (!updated) throw new AppError('Event not found', 404);
    return updated;
  },

  async uploadPhotos(eventId, files, metadata = {}) {
    const event = await this.getEventWithPhotos(eventId);
    if (!files || files.length === 0) {
      throw new AppError('Please select at least one photograph to upload', 400);
    }

    const customPrice =
      metadata.pricePaise !== undefined && metadata.pricePaise !== ''
        ? assertPositiveInt(metadata.pricePaise, 'pricePaise')
        : undefined;

    const captureLabel = metadata.captureLabel?.trim() || 'Event Gallery';
    const customTitle = metadata.title?.trim();

    const uploaded = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const title =
        customTitle && files.length === 1
          ? customTitle
          : customTitle
            ? `${customTitle} #${i + 1}`
            : file.originalname.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

      const photo = await store.uploadPhoto({
        event,
        file,
        title,
        pricePaise: customPrice,
        captureLabel,
      });
      uploaded.push(photo);
    }
    return uploaded;
  },

  async updatePhoto(eventId, photoId, input) {
    const updates = {};
    if (input?.title !== undefined) updates.title = assertNonEmptyString(input.title, 'title');
    if (input?.captureLabel !== undefined) {
      updates.capture_label = String(input.captureLabel).trim();
    }
    if (input?.pricePaise !== undefined) {
      updates.price_paise = assertPositiveInt(input.pricePaise, 'pricePaise');
    }

    const photo = await store.updatePhoto(eventId, photoId, updates);
    if (!photo) throw new AppError('Photograph not found', 404);
    return photo;
  },
};
