import fs from 'node:fs/promises';
import { store } from '../db/store.js';
import { AppError } from '../middleware/validate.js';
import { verifyDownloadToken } from '../utils/security.js';

export const downloadService = {
  async getAuthorizedOriginal({ paymentReference, photoId, token }) {
    const tokenCheck = verifyDownloadToken(token, paymentReference.toUpperCase());
    if (!tokenCheck.valid) {
      throw new AppError(tokenCheck.reason, 403);
    }

    const result = await store.getAuthorizedOriginalPhoto(paymentReference, photoId);
    if (result.error) {
      throw new AppError(result.error, result.statusCode || 403);
    }

    const { photo, buffer, localFilePath, storageMissing } = result;
    const downloadName = photo.file_name || `${photo.id}.jpg`;

    if (buffer) {
      return { photo, downloadName, buffer };
    }

    if (localFilePath) {
      try {
        const localBuffer = await fs.readFile(localFilePath);
        return { photo, downloadName, buffer: localBuffer };
      } catch {
        // Seeded demo photos fall through to high-res asset fetch after strict authorization
      }
    }

    if (photo.preview_url?.startsWith('http') && (storageMissing || localFilePath)) {
      const highResUrl = photo.preview_url.replace('w=1000&q=75', 'w=2400&q=95');
      const upstream = await fetch(highResUrl);
      if (upstream.ok) {
        const fetchedBuf = Buffer.from(await upstream.arrayBuffer());
        return { photo, downloadName, buffer: fetchedBuf };
      }
    }

    throw new AppError('Original file not found in private storage', 404);
  },
};
