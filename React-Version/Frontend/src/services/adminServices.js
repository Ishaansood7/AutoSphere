import api from './api';

export async function getAdminStats() {
  const { data } = await api.get('/admin/stats');
  return data;
}

export async function getAdminBookings(params = {}) {
  const { data } = await api.get('/admin/bookings', { params });
  return data;
}

export async function updateAdminBookingStatus(bookingId, payload) {
  const { data } = await api.patch(`/bookings/${bookingId}/status`, payload);
  return data;
}

export async function cancelAdminBooking(bookingId, payload = {}) {
  const { data } = await api.post(`/bookings/${bookingId}/cancel`, payload);
  return data;
}

export async function reconcileAdminPayment(paymentId) {
  const { data } = await api.post(`/payments/${paymentId}/reconcile`);
  return data;
}

export async function getAdminUsers(params = {}) {
  const { data } = await api.get('/admin/users', { params });
  return data;
}

export async function updateAdminUser(userId, payload) {
  const { data } = await api.patch(`/admin/users/${userId}`, payload);
  return data;
}

export async function getAdminMessages(params = {}) {
  const { data } = await api.get('/contact', { params });
  return data;
}

export async function updateAdminMessage(messageId, payload) {
  const { data } = await api.patch(`/contact/${messageId}`, payload);
  return data;
}

export async function getAdminPayments(params = {}) {
  const { data } = await api.get('/admin/payments', { params });
  return data;
}

export async function refundAdminPayment(paymentId, payload = {}, idempotencyKey) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const { data } = await api.post(`/payments/${paymentId}/refund`, payload, { headers });
  return data;
}

export async function getAdminAuditLogs(params = {}) {
  const { data } = await api.get('/admin/audit-logs', { params });
  return data;
}

export async function uploadFleetImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  formData.append('scope', 'fleet');
  const { data } = await api.post('/admin/uploads', formData, {
    headers: {
      'Content-Type': undefined,
    },
  });
  return data;
}

export async function createAdminVehicle(payload) {
  const { data } = await api.post('/vehicles', payload);
  return data;
}

export async function updateAdminVehicle(vehicleId, payload) {
  const { data } = await api.put(`/vehicles/${vehicleId}`, payload);
  return data;
}

export async function deleteAdminVehicle(vehicleId) {
  const { data } = await api.delete(`/vehicles/${vehicleId}`);
  return data;
}

export async function getCatalogBrands() {
  const { data } = await api.get('/vehicles/catalog/brands');
  return data;
}

export async function getCatalogModels(brand) {
  const { data } = await api.get('/vehicles/catalog/models', { params: { brand } });
  return data;
}

export async function getHubs(includeInactive = false) {
  const { data } = await api.get('/hubs', {
    params: includeInactive ? { includeInactive: 'true' } : undefined,
  });
  return data;
}

export async function geocodeHubAddress(q) {
  const { data } = await api.get('/hubs/geocode', { params: { q } });
  return data;
}

export async function createAdminHub(payload) {
  const { data } = await api.post('/hubs', payload);
  return data;
}

export async function updateAdminHub(hubId, payload) {
  const { data } = await api.patch(`/hubs/${hubId}`, payload);
  return data;
}

export async function getAdminLoyaltyOverview() {
  const { data } = await api.get('/growth/admin/loyalty/overview');
  return data;
}

export async function issueAdminLoyaltyCard(payload) {
  const { data } = await api.post('/growth/admin/loyalty/cards', payload);
  return data;
}

export async function updateAdminLoyaltyCard(cardId, payload) {
  const { data } = await api.patch(`/growth/admin/loyalty/cards/${cardId}`, payload);
  return data;
}

export async function settleAdminBooking(bookingId, payload) {
  const { data } = await api.patch(`/admin/bookings/${bookingId}/settlement`, payload);
  return data;
}

export async function refundAdminDeposit(bookingId, payload = {}) {
  const { data } = await api.post(`/admin/bookings/${bookingId}/refund-deposit`, payload);
  return data;
}

export async function getPricingRules() {
  const { data } = await api.get('/admin/pricing/rules');
  return data;
}

export async function createPricingRule(payload) {
  const { data } = await api.post('/admin/pricing/rules', payload);
  return data;
}

export async function updatePricingRule(ruleId, payload) {
  const { data } = await api.patch(`/admin/pricing/rules/${ruleId}`, payload);
  return data;
}

export async function deletePricingRule(ruleId) {
  const { data } = await api.delete(`/admin/pricing/rules/${ruleId}`);
  return data;
}

export async function submitAdminDamageReport(bookingId, payload) {
  const { data } = await api.post(`/admin/bookings/${bookingId}/damage-report`, payload);
  return data;
}

export async function collectAdminPickupBalance(bookingId, payload = {}) {
  const { data } = await api.post(`/admin/bookings/${bookingId}/collect-balance`, payload);
  return data;
}
