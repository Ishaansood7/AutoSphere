const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const MAX_FAILED_LOGIN_PER_IP = 30;

const buckets = new Map();

// Prune expired buckets periodically without holding the Node event loop open.
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function setStandardRateLimitHeaders(res, { limit, remaining, resetAt }) {
  const resetSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  res.setHeader('RateLimit-Limit', String(limit));
  res.setHeader('RateLimit-Remaining', String(Math.max(0, remaining)));
  res.setHeader('RateLimit-Reset', String(resetSeconds));
}

function sendRateLimitResponse(res, retryAfterMs, message, limit = null, req = null) {
  const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  res.set('Retry-After', String(retryAfterSeconds));
  if (limit !== null) {
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', '0');
    res.setHeader('RateLimit-Reset', String(retryAfterSeconds));
  }
  return res.status(429).json({
    success: false,
    message,
    code: 'RATE_LIMITED',
    retryAfterSeconds,
    ...(req?.id ? { requestId: req.id } : {}),
  });
}

function getEntry(key) {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    return null;
  }
  return existing;
}

function incrementBucket(key, windowMs) {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return fresh;
  }
  existing.count += 1;
  return existing;
}

function getLoginBucketKeys(email, ip) {
  const normalized = normalizeEmail(email) || 'anonymous';
  return {
    pairKey: `login:pair:${normalized}::${ip}`,
    emailKey: `login:email:${normalized}`,
    ipKey: `login:ip:${ip}`,
  };
}

/**
 * Block further login attempts after 5 failures for the same identifier/IP within 15 minutes.
 */
function checkLoginLockout(req, res, next) {
  const ip = getClientIp(req);
  const email = normalizeEmail(req.body?.email);
  const { pairKey, emailKey, ipKey } = getLoginBucketKeys(email, ip);
  const now = Date.now();

  const pairEntry = getEntry(pairKey);
  if (pairEntry && pairEntry.count >= MAX_FAILED_LOGIN_ATTEMPTS) {
    return sendRateLimitResponse(
      res,
      pairEntry.resetAt - now,
      'Too many failed login attempts. Please wait 15 minutes before trying again.',
      MAX_FAILED_LOGIN_ATTEMPTS,
      req
    );
  }

  if (email) {
    const emailEntry = getEntry(emailKey);
    if (emailEntry && emailEntry.count >= MAX_FAILED_LOGIN_ATTEMPTS) {
      return sendRateLimitResponse(
        res,
        emailEntry.resetAt - now,
        'Too many failed login attempts for this account. Please try again later.',
        MAX_FAILED_LOGIN_ATTEMPTS,
        req
      );
    }
  }

  const ipEntry = getEntry(ipKey);
  if (ipEntry && ipEntry.count >= MAX_FAILED_LOGIN_PER_IP) {
    return sendRateLimitResponse(
      res,
      ipEntry.resetAt - now,
      'Too many failed login attempts from this network. Please try again later.',
      MAX_FAILED_LOGIN_PER_IP,
      req
    );
  }

  return next();
}

function recordFailedLogin(email, ip) {
  const { pairKey, emailKey, ipKey } = getLoginBucketKeys(email, ip);
  incrementBucket(pairKey, FIFTEEN_MINUTES_MS);
  if (normalizeEmail(email)) {
    incrementBucket(emailKey, FIFTEEN_MINUTES_MS);
  }
  incrementBucket(ipKey, FIFTEEN_MINUTES_MS);
}

function resetLoginAttempts(email, ip) {
  const { pairKey, emailKey } = getLoginBucketKeys(email, ip);
  buckets.delete(pairKey);
  if (normalizeEmail(email)) {
    buckets.delete(emailKey);
  }
}

function createRateLimiter({
  windowMs = FIFTEEN_MINUTES_MS,
  max,
  keyPrefix,
  message,
  keyGenerator,
  skip,
}) {
  return (req, res, next) => {
    if (skip && skip(req)) {
      return next();
    }
    const resolvedMax = typeof max === 'function' ? max(req) : max;
    const keySuffix = keyGenerator ? keyGenerator(req) : getClientIp(req);
    const key = `${keyPrefix}:${keySuffix}`;
    const entry = incrementBucket(key, windowMs);
    const remaining = resolvedMax - entry.count;

    setStandardRateLimitHeaders(res, {
      limit: resolvedMax,
      remaining,
      resetAt: entry.resetAt,
    });

    if (entry.count > resolvedMax) {
      return sendRateLimitResponse(
        res,
        entry.resetAt - Date.now(),
        message || 'Too many requests. Please try again later.',
        resolvedMax,
        req
      );
    }
    return next();
  };
}

function parsePositiveLimit(envName, fallback) {
  const val = Number.parseInt(process.env[envName] || '', 10);
  return Number.isFinite(val) && val > 0 ? val : fallback;
}

const globalApiLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_GLOBAL_MAX', 1000),
  keyPrefix: 'api:global',
  message: 'Too many requests from this network. Please try again shortly.',
  skip: (req) => req.path === '/health' || req.path === '/',
});

const searchLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_SEARCH_MAX', 240),
  keyPrefix: 'vehicles:search',
  message: 'Too many fleet search requests. Please pause briefly and try again.',
});

const contactSubmitLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_CONTACT_MAX', 15),
  keyPrefix: 'contact:submit',
  message: 'Too many support inquiries sent from this network. Please wait before submitting again.',
});

const bookingCreateLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_BOOKING_MAX', 60),
  keyPrefix: 'bookings:create',
  keyGenerator: (req) => String(req.user?._id || getClientIp(req)),
  message: 'Too many booking attempts in a short period. Please wait before retrying.',
});

const paymentLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_PAYMENT_MAX', 60),
  keyPrefix: 'payments:api',
  keyGenerator: (req) => String(req.user?._id || getClientIp(req)),
  message: 'Too many payment requests. Please wait a few minutes and try again.',
});

const uploadLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: () => parsePositiveLimit('RATE_LIMIT_UPLOAD_MAX', 30),
  keyPrefix: 'admin:uploads',
  keyGenerator: (req) => String(req.user?._id || getClientIp(req)),
  message: 'Too many image upload requests. Please try again shortly.',
});

function clearAllRateLimits() {
  buckets.clear();
}

module.exports = {
  FIFTEEN_MINUTES_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  getClientIp,
  checkLoginLockout,
  recordFailedLogin,
  resetLoginAttempts,
  createRateLimiter,
  globalApiLimiter,
  searchLimiter,
  contactSubmitLimiter,
  bookingCreateLimiter,
  paymentLimiter,
  uploadLimiter,
  clearAllRateLimits,
};
