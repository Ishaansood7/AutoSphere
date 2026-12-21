import api from './api';

export async function createPaymentOrder(bookingId, idempotencyKey, purpose = 'booking') {
  const response = await api.post(
    '/payments/order',
    { bookingId, purpose },
    idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined
  );
  return response.data;
}

export async function verifyPayment(payload) {
  const response = await api.post('/payments/verify', payload);
  return response.data;
}

export async function reconcilePayment(paymentId) {
  const response = await api.post(`/payments/${paymentId}/reconcile`);
  return response.data;
}

export async function getMyPayments() {
  const response = await api.get('/payments/me');
  return response.data;
}

export async function getPaymentInvoice(id) {
  const response = await api.get(`/payments/${id}/invoice`);
  return response.data;
}

export async function downloadInvoiceHtml(id, invoiceNumber = 'autosphere-invoice') {
  const response = await api.get(`/payments/${id}/invoice`, {
    params: { format: 'html', download: '1' },
    responseType: 'blob',
  });
  const blob = new Blob([response.data], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${invoiceNumber}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
