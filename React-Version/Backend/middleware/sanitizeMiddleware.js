const DANGEROUS_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Inspect nested request payloads/queries for Mongo `$` operators or prototype pollution keys.
 * Built to be Express 5 safe (never reassigns the read-only `req.query` property).
 */
function findUnsafeKey(value, pathPrefix = '', seen = new Set()) {
  if (!value || typeof value !== 'object') {
    return null;
  }

  if (seen.has(value)) {
    return null;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findUnsafeKey(value[i], `${pathPrefix}[${i}]`, seen);
      if (hit) return hit;
    }
    return null;
  }

  // Own keys check + explicit check for own __proto__ via Object.getOwnPropertyNames
  for (const key of Object.getOwnPropertyNames(value)) {
    if (
      DANGEROUS_PROTO_KEYS.has(key) ||
      key.startsWith('$') ||
      /\[\s*\$[^[\]]*\s*\]/.test(key)
    ) {
      return pathPrefix ? `${pathPrefix}.${key}` : key;
    }
    const nested = value[key];
    if (nested && typeof nested === 'object') {
      const hit = findUnsafeKey(nested, pathPrefix ? `${pathPrefix}.${key}` : key, seen);
      if (hit) return hit;
    }
  }

  return null;
}

/**
 * Remove NUL bytes from strings in-place without mutating special password characters.
 */
function stripNullBytesInObject(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || Buffer.isBuffer(value)) {
    return value;
  }
  if (seen.has(value)) return value;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (typeof value[i] === 'string') {
        value[i] = value[i].replace(/\0/g, '');
      } else if (value[i] && typeof value[i] === 'object') {
        stripNullBytesInObject(value[i], seen);
      }
    }
    return value;
  }

  for (const key of Object.keys(value)) {
    const val = value[key];
    if (typeof val === 'string') {
      value[key] = val.replace(/\0/g, '');
    } else if (val && typeof val === 'object') {
      stripNullBytesInObject(val, seen);
    }
  }
  return value;
}

/**
 * Neutralize raw HTML tags in plain-text message/profile fields while preserving readable punctuation.
 */
function sanitizePlainText(input) {
  return String(input || '')
    .replace(/\0/g, '')
    .replace(/<\s*\/?\s*script[^>]*>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .trim();
}

function sanitizeRequestMiddleware(req, res, next) {
  const skipRawBody = req.originalUrl && req.originalUrl.startsWith('/api/payments/webhook');

  const queryHit = findUnsafeKey(req.query, 'query');
  if (queryHit) {
    return res.status(400).json({
      success: false,
      message: 'Forbidden operator or key detected in query parameters',
      code: 'NOSQL_OPERATOR_REJECTED',
      requestId: req.id,
    });
  }

  const paramsHit = findUnsafeKey(req.params, 'params');
  if (paramsHit) {
    return res.status(400).json({
      success: false,
      message: 'Forbidden operator or key detected in route parameters',
      code: 'NOSQL_OPERATOR_REJECTED',
      requestId: req.id,
    });
  }

  if (!skipRawBody && req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const bodyHit = findUnsafeKey(req.body, 'body');
    if (bodyHit) {
      return res.status(400).json({
        success: false,
        message: 'Forbidden Mongo operator or prototype key detected in request payload',
        code: 'NOSQL_OPERATOR_REJECTED',
        requestId: req.id,
      });
    }
    stripNullBytesInObject(req.body);
  }

  return next();
}

module.exports = {
  findUnsafeKey,
  stripNullBytesInObject,
  sanitizePlainText,
  sanitizeRequestMiddleware,
};
