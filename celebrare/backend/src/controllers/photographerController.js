import { photographerService } from '../services/photographerService.js';

export const photographerController = {
  async list(_req, res) {
    const photographers = await photographerService.listAll();
    res.json({ photographers });
  },

  async getOne(req, res) {
    const photographer = await photographerService.getById(req.params.id);
    res.json({ photographer });
  },

  async register(req, res) {
    const photographer = await photographerService.register(req.body);
    res.status(201).json({ photographer });
  },

  async updateProfile(req, res) {
    const photographer = await photographerService.updateProfileAndUpi(req.params.id, req.body);
    res.json({ photographer });
  },

  async saveUpiDetails(req, res) {
    const result = await photographerService.saveBankAccount(req.params.id, req.body);
    res.json(result);
  },

  async listEvents(req, res) {
    const events = await photographerService.listEventsForPhotographer(req.params.id);
    res.json({ events });
  },
};
