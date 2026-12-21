import api from './api';

export async function getBookingQuote(payload) {
  const response = await api.post('/bookings/quote', payload);
  return response.data;
}

export async function createBooking(payload, idempotencyKey) {
  const response = await api.post(
    '/bookings',
    payload,
    idempotencyKey
      ? { headers: { 'Idempotency-Key': idempotencyKey } }
      : undefined
  );
  return response.data;
}

export async function getMyBookings(params = {}) {
  const response = await api.get('/bookings/me', { params });
  return response.data;
}

export async function getBookingById(id) {
  const response = await api.get(`/bookings/${id}`);
  return response.data;
}

export async function getBookingExtensionQuote(id, newReturnDate) {
  const response = await api.get(`/bookings/${id}/quote`, {
    params: { newReturnDate },
  });
  return response.data;
}

export async function cancelBooking(id, reason = '') {
  const response = await api.post(`/bookings/${id}/cancel`, { reason });
  return response.data;
}

export async function extendBooking(id, payload) {
  const response = await api.post(`/bookings/${id}/extend`, payload);
  return response.data;
}

export async function getBookingTelemetry(id) {
  const response = await api.get(`/bookings/${id}/telemetry`);
  return response.data;
}

export async function getBookingDamageReport(id) {
  const response = await api.get(`/bookings/${id}/damage-report`);
  return response.data;
}
