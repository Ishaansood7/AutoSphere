const crypto = require('node:crypto');
const logger = require('../services/logger');
const { recordRequestMetric } = require('../services/observabilityService');

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{8,64}$/;

/**
 * Assign a correlation ID (`X-Request-Id`) and emit redacted structured HTTP request logs.
 * Never logs query strings (tokens/signatures), Authorization headers, or Cookies.
 */
function requestContextMiddleware(req, res, next) {
  const incomingId = String(req.get('x-request-id') || '').trim();
  const requestId = SAFE_REQUEST_ID_REGEX.test(incomingId)
    ? incomingId
    : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedNs = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedNs) / 1e6;
    const roundedMs = Math.round(durationMs * 10) / 10;
    const pathWithoutQuery = String(req.originalUrl || req.url || '').split('?')[0];
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

    recordRequestMetric(res.statusCode, roundedMs);

    logger[level]('http.request', {
      requestId,
      method: req.method,
      path: pathWithoutQuery,
      statusCode: res.statusCode,
      durationMs: roundedMs,
      ip: req.ip || req.socket?.remoteAddress || '',
      userId: req.user?._id ? req.user._id.toString() : undefined,
      role: req.user?.role,
    });
  });

  return next();
}

module.exports = requestContextMiddleware;
