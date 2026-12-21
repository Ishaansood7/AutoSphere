const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');

const SENSITIVE_KEY_PATTERN = /^(password|passwordHash|secret|token|refreshToken|accessToken|emailVerifyTokenHash|resetPasswordTokenHash|signature|razorpaySignature|rawEventIds|cookie|authorization|data)$/i;
const OMIT_KEY_PATTERN = /^(__v)$/i;

/**
 * Recursively normalize and redact sensitive fields from audit snapshots.
 */
function redactAuditValue(value, depth = 0) {
  if (value === null || value === undefined) {
    return null;
  }

  if (depth > 5) {
    return '[TRUNCATED]';
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }

  if (Buffer.isBuffer(value)) {
    return `[Buffer ${value.length} bytes]`;
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactAuditValue(item, depth + 1));
  }

  const plain = typeof value.toObject === 'function' ? value.toObject({ virtuals: false }) : value;
  const result = {};

  for (const [key, val] of Object.entries(plain)) {
    if (OMIT_KEY_PATTERN.test(key)) {
      continue;
    }
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = '[REDACTED]';
      continue;
    }
    if (key === '_id' && val && typeof val.toString === 'function') {
      result.id = val.toString();
      continue;
    }
    result[key] = redactAuditValue(val, depth + 1);
  }

  return result;
}

/**
 * Extract normalized client IP and truncated user-agent from Express request.
 */
function extractRequestMeta(req) {
  if (!req) {
    return { ip: '', userAgent: '' };
  }

  const forwarded = req.headers?.['x-forwarded-for'];
  const rawIp = typeof forwarded === 'string' && forwarded.trim()
    ? forwarded.split(',')[0].trim()
    : req.ip || req.socket?.remoteAddress || '';

  const userAgent = String(req.headers?.['user-agent'] || '').slice(0, 300);

  return {
    ip: String(rawIp).slice(0, 120),
    userAgent,
  };
}

/**
 * Persist an immutable admin audit log record. Never crashes the outer request on transient failure.
 */
async function recordAuditLog({
  req = null,
  actor = null,
  action,
  entityType,
  entityId,
  before = null,
  after = null,
  metadata = null,
}) {
  try {
    const resolvedActor = actor || req?.user;
    if (!resolvedActor || !resolvedActor._id) {
      return null;
    }

    const { ip, userAgent } = extractRequestMeta(req);

    return await AuditLog.create({
      actor: resolvedActor._id,
      actorEmail: resolvedActor.email || '',
      action,
      entityType,
      entityId: String(entityId),
      before: before !== null && before !== undefined ? redactAuditValue(before) : null,
      after: after !== null && after !== undefined ? redactAuditValue(after) : null,
      metadata: metadata !== null && metadata !== undefined ? redactAuditValue(metadata) : null,
      ip,
      userAgent,
    });
  } catch (error) {
    console.error('Failed to record audit log:', error.message);
    return null;
  }
}

module.exports = {
  redactAuditValue,
  extractRequestMeta,
  recordAuditLog,
};
