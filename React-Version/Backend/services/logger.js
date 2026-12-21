const SENSITIVE_KEY_PATTERN =
  /^(password|passwordHash|secret|token|refreshToken|accessToken|emailVerifyTokenHash|emailVerificationTokenHash|resetPasswordTokenHash|passwordResetTokenHash|signature|razorpaySignature|cookie|authorization|jwt|__v)$/i;

const PII_EMAIL_KEY_PATTERN = /^(email|actorEmail)$/i;
const PII_PHONE_KEY_PATTERN = /^(phone|contact)$/i;

function maskEmail(email) {
  const raw = String(email || '').trim();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 1) return raw ? '***' : '';
  return `${raw[0]}***${raw.slice(atIdx)}`;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\s+/g, '');
  if (digits.length <= 4) return digits ? '****' : '';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function sanitizeLogData(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 5) return '[TRUNCATED]';
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}...[truncated]` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogData(item, depth + 1));
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }
    if (PII_EMAIL_KEY_PATTERN.test(key) && typeof val === 'string') {
      out[key] = maskEmail(val);
      continue;
    }
    if (PII_PHONE_KEY_PATTERN.test(key) && typeof val === 'string') {
      out[key] = maskPhone(val);
      continue;
    }
    out[key] = sanitizeLogData(val, depth + 1);
  }
  return out;
}

function emit(level, event, meta = {}) {
  if (process.env.LOG_SILENT === 'true') return;

  const record = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...sanitizeLogData(meta),
  };

  const line = JSON.stringify(record);
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

module.exports = {
  maskEmail,
  maskPhone,
  sanitizeLogData,
  info: (event, meta) => emit('info', event, meta),
  warn: (event, meta) => emit('warn', event, meta),
  error: (event, meta) => emit('error', event, meta),
};
