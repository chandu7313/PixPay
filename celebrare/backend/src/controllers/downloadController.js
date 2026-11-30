import { downloadService } from '../services/downloadService.js';

export const downloadController = {
  async downloadOriginal(req, res) {
    const { paymentReference, photoId } = req.params;
    const token = req.query.token;

    const { photo, downloadName, buffer } = await downloadService.getAuthorizedOriginal({
      paymentReference,
      photoId,
      token,
    });

    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('Content-Type', photo.mime_type || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  },
};
