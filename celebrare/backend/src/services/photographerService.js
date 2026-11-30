import { store } from '../db/store.js';
import { AppError, assertEmail, assertNonEmptyString, assertUuid } from '../middleware/validate.js';
import { isValidUpiId } from '../utils/upi.js';

export const photographerService = {
  async listAll() {
    return store.listPhotographers();
  },

  async getById(id) {
    assertUuid(id, 'photographerId');
    const photographer = await store.getPhotographerById(id);
    if (!photographer) throw new AppError('Photographer not found', 404);
    return photographer;
  },

  async register(input) {
    const fullName = assertNonEmptyString(input?.fullName, 'fullName');
    const studioName = assertNonEmptyString(input?.studioName, 'studioName');
    const email = assertEmail(input?.email, 'email');
    const upiId = assertNonEmptyString(input?.upiId, 'upiId');

    if (!isValidUpiId(upiId)) {
      throw new AppError(
        'Invalid UPI ID format. Expected format like name@okicici or studio@oksbi',
        400
      );
    }

    const bankAlertEmail = input?.bankAlertEmail?.trim()
      ? assertEmail(input.bankAlertEmail, 'bankAlertEmail')
      : email;

    return store.createPhotographer({
      fullName,
      studioName,
      email,
      upiId,
      bankAlertEmail,
      bankName: input?.bankName?.trim(),
      accountLast4: input?.accountLast4?.trim(),
      city: input?.city?.trim(),
      bio: input?.bio?.trim(),
    });
  },

  async updateProfileAndUpi(id, input) {
    assertUuid(id, 'photographerId');
    const profileUpdates = {};
    const bankUpdates = {};

    if (input?.fullName !== undefined) {
      profileUpdates.full_name = assertNonEmptyString(input.fullName, 'fullName');
      bankUpdates.account_holder_name = profileUpdates.full_name;
    }
    if (input?.studioName !== undefined) {
      profileUpdates.studio_name = assertNonEmptyString(input.studioName, 'studioName');
    }
    if (input?.city !== undefined) profileUpdates.city = String(input.city).trim();
    if (input?.bio !== undefined) profileUpdates.bio = String(input.bio).trim();

    if (input?.upiId !== undefined) {
      const upiId = assertNonEmptyString(input.upiId, 'upiId');
      if (!isValidUpiId(upiId)) {
        throw new AppError('Invalid UPI ID format', 400);
      }
      bankUpdates.upi_id = upiId;
    }

    if (input?.bankAlertEmail !== undefined) {
      bankUpdates.bank_alert_email = assertEmail(input.bankAlertEmail, 'bankAlertEmail');
    }

    const updated = await store.updatePhotographerAndBank(id, { profileUpdates, bankUpdates });
    if (!updated) throw new AppError('Photographer not found', 404);
    return updated;
  },

  async saveBankAccount(photographerId, input) {
    const photographer = await this.getById(photographerId);
    const upiId = assertNonEmptyString(input?.upiId, 'upiId');
    if (!isValidUpiId(upiId)) {
      throw new AppError('Invalid UPI ID format', 400);
    }

    const bankAlertEmail = input?.bankAlertEmail?.trim()
      ? assertEmail(input.bankAlertEmail, 'bankAlertEmail')
      : photographer.bank_alert_email || photographer.email;

    const account = await store.saveBankAccount(photographerId, {
      upiId,
      accountHolderName: input?.accountHolderName?.trim() || photographer.full_name,
      bankName: input?.bankName?.trim(),
      accountLast4: input?.accountLast4?.trim(),
      bankAlertEmail,
      isPrimary: input?.isPrimary !== undefined ? Boolean(input.isPrimary) : true,
    });

    return {
      bankAccount: account,
      photographer: await store.getPhotographerById(photographerId),
    };
  },

  async listEventsForPhotographer(photographerId) {
    await this.getById(photographerId);
    return store.listEvents({ photographerId });
  },
};
