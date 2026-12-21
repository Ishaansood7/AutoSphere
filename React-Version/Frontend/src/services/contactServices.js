import api from './api';

export async function submitContactMessage(payload) {
  const response = await api.post('/contact', payload);
  return response.data;
}
