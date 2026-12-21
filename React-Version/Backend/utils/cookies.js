const { getRefreshCookieMaxAgeMs } = require('./authTokens');

const REFRESH_COOKIE_NAME = 'autosphere_refresh';
const DEV_DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

function getAllowedOrigins() {
  const configured = process.env.CLIENT_ORIGIN;
  if (configured && configured.trim()) {
    return configured
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean);
  }
  return process.env.NODE_ENV === 'production' ? [] : DEV_DEFAULT_ORIGINS;
}

function getPrimaryClientOrigin() {
  return getAllowedOrigins()[0] || 'http://localhost:5173';
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth',
  };
}

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...getRefreshCookieOptions(),
    maxAge: getRefreshCookieMaxAgeMs(),
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
}

/**
 * Validate origin and custom-header CSRF protection for cookie-authenticated auth endpoints.
 */
function verifyCsrfForCookieRequest(req) {
  const allowedOrigins = getAllowedOrigins();
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  if (originHeader) {
    const normalizedOrigin = originHeader.trim().replace(/\/+$/, '');
    if (!allowedOrigins.includes(normalizedOrigin)) {
      return { ok: false, message: 'Forbidden: origin not allowed' };
    }
  } else if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.includes(refererOrigin)) {
        return { ok: false, message: 'Forbidden: referer origin not allowed' };
      }
    } catch {
      return { ok: false, message: 'Forbidden: invalid referer' };
    }
  }

  const requestedWith = req.get('x-requested-with');
  if (requestedWith !== 'XMLHttpRequest') {
    return { ok: false, message: 'Forbidden: missing CSRF protection header' };
  }

  return { ok: true };
}

module.exports = {
  REFRESH_COOKIE_NAME,
  getAllowedOrigins,
  getPrimaryClientOrigin,
  parseCookies,
  setRefreshCookie,
  clearRefreshCookie,
  verifyCsrfForCookieRequest,
};
