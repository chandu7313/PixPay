const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || data.reason || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),

  listPhotographers: () => request('/photographers'),
  listPhotographerEvents: (id) => request(`/photographers/${encodeURIComponent(id)}/events`),
  createPhotographer: (payload) =>
    request('/photographers', { method: 'POST', body: JSON.stringify(payload) }),
  updatePhotographer: (id, payload) =>
    request(`/photographers/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  savePhotographerUpi: (id, payload) =>
    request(`/photographers/${id}/upi`, { method: 'PUT', body: JSON.stringify(payload) }),

  calculateGuestQuote: (payload) =>
    request('/guests/checkout/quote', { method: 'POST', body: JSON.stringify(payload) }),

  listEvents: (photographerId) =>
    request(photographerId ? `/events?photographerId=${encodeURIComponent(photographerId)}` : '/events'),
  getEvent: (slugOrId) => request(`/events/${encodeURIComponent(slugOrId)}`),
  createEvent: (payload) =>
    request('/events', { method: 'POST', body: JSON.stringify(payload) }),
  updateEvent: (eventId, payload) =>
    request(`/events/${encodeURIComponent(eventId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updatePhotograph: (eventId, photoId, payload) =>
    request(`/events/${encodeURIComponent(eventId)}/photos/${encodeURIComponent(photoId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  uploadEventPhotos: (eventId, formData) =>
    request(`/events/${encodeURIComponent(eventId)}/photos`, {
      method: 'POST',
      body: formData,
    }),

  listPayments: (photographerId) =>
    request(
      photographerId ? `/payments?photographerId=${encodeURIComponent(photographerId)}` : '/payments'
    ),
  createPaymentRequest: (payload) =>
    request('/payments', { method: 'POST', body: JSON.stringify(payload) }),
  getPaymentStatus: (paymentReference) =>
    request(`/payments/${encodeURIComponent(paymentReference)}`),

  getBankEmailLogs: () => request('/webhooks/logs'),
  simulateBankEmail: (payload) =>
    request('/webhooks/simulate-bank-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resolveDownloadUrl: (relativePath) => {
    if (!relativePath) return '#';
    if (relativePath.startsWith('http')) return relativePath;
    if (API_BASE.startsWith('http')) {
      const origin = new URL(API_BASE).origin;
      return `${origin}${relativePath}`;
    }
    return relativePath;
  },
};
