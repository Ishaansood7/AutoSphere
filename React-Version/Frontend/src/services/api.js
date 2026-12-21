import axios from 'axios';

const RAW_API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API_BASE_URL = RAW_API_URL.endsWith('/api') ? RAW_API_URL : `${RAW_API_URL}/api`;

const AUTH_NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
];

let accessToken = '';
let inFlightRefresh = null;
let sessionCallbacks = {
  onRefreshed: null,
  onUnauthorized: null,
};

export function setAccessToken(token) {
  accessToken = token || '';
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = '';
}

export function setSessionCallbacks(callbacks) {
  sessionCallbacks = {
    onRefreshed: callbacks?.onRefreshed || null,
    onUnauthorized: callbacks?.onUnauthorized || null,
  };
}

export function extractApiError(error, fallbackMessage = 'Request failed') {
  if (error instanceof Error && error.isNormalizedApiError) {
    return error;
  }

  const responseData = error?.response?.data;
  const message =
    responseData?.message ||
    error?.message ||
    fallbackMessage;

  const normalized = new Error(message);
  normalized.isNormalizedApiError = true;
  normalized.status = error?.response?.status || error?.status || 0;
  normalized.code = responseData?.code || error?.code || null;
  normalized.errors = responseData?.errors || null;
  normalized.retryAfterSeconds = responseData?.retryAfterSeconds || null;
  return normalized;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

function shouldSkipRefresh(config) {
  if (!config || config._skipAuthRefresh) return true;
  const url = String(config.url || '');
  return AUTH_NO_REFRESH_PATHS.some((path) => url.includes(path));
}

export async function refreshAccessToken() {
  if (!inFlightRefresh) {
    inFlightRefresh = api
      .post('/auth/refresh', {}, { _skipAuthRefresh: true })
      .then((res) => {
        const nextToken = res.data?.token || '';
        setAccessToken(nextToken);
        if (sessionCallbacks.onRefreshed) {
          sessionCallbacks.onRefreshed({
            token: nextToken,
            user: res.data?.user || null,
          });
        }
        return res.data;
      })
      .finally(() => {
        inFlightRefresh = null;
      });
  }
  return inFlightRefresh;
}

api.interceptors.request.use(
  (config) => {
    if (accessToken && !config.headers?.Authorization) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(extractApiError(error))
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (status === 401 && originalRequest && !originalRequest._retry && !shouldSkipRefresh(originalRequest)) {
      originalRequest._retry = true;
      try {
        const refreshed = await refreshAccessToken();
        if (refreshed?.token) {
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${refreshed.token}`;
          return api(originalRequest);
        }
      } catch (refreshErr) {
        clearAccessToken();
        if (sessionCallbacks.onUnauthorized) {
          sessionCallbacks.onUnauthorized();
        }
        return Promise.reject(extractApiError(refreshErr, 'Session expired. Please sign in again.'));
      }

      clearAccessToken();
      if (sessionCallbacks.onUnauthorized) {
        sessionCallbacks.onUnauthorized();
      }
    }

    return Promise.reject(extractApiError(error));
  }
);

export default api;
