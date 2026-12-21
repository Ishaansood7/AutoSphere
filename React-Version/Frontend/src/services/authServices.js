import api, { refreshAccessToken } from './api';

export async function registerUser(payload) {
  const response = await api.post('/auth/register', payload);
  return response.data;
}

export async function loginUser(payload) {
  const response = await api.post('/auth/login', payload);
  return response.data;
}

export async function refreshSession() {
  return refreshAccessToken();
}

export async function logoutUser() {
  const response = await api.post('/auth/logout', {}, { _skipAuthRefresh: true });
  return response.data;
}

export async function getCurrentUser() {
  const response = await api.get('/auth/me');
  return response.data;
}

export async function forgotPassword(email) {
  const response = await api.post('/auth/forgot-password', { email });
  return response.data;
}

export async function resetPassword({ token, password }) {
  const response = await api.post('/auth/reset-password', { token, password });
  return response.data;
}

export async function verifyEmail(token) {
  const response = await api.post('/auth/verify-email', { token });
  return response.data;
}

export async function resendVerification() {
  const response = await api.post('/auth/resend-verification');
  return response.data;
}

export async function exportMyData() {
  const response = await api.get('/auth/me/export');
  return response.data;
}

export async function deleteMyAccount(password) {
  const response = await api.delete('/auth/me', { data: { password } });
  return response.data;
}

export async function fetchLegalConfig() {
  const response = await api.get('/legal/config');
  return response.data;
}

export async function getMyKycDocuments() {
  const response = await api.get('/kyc/me');
  return response.data;
}

export async function uploadKycDocument(formData) {
  const response = await api.post('/kyc/documents', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export async function getMyLoyaltyProfile() {
  const response = await api.get('/growth/loyalty/me');
  return response.data;
}
