const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const DEFAULT_ACCESS_EXPIRES_IN = '15m';
const DEFAULT_REFRESH_EXPIRES_IN = '7d';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Convert a JWT duration string (e.g. "15m", "7d", "24h") or numeric seconds into milliseconds.
 */
function parseDurationMs(value, fallbackMs) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value * 1000;
  }
  const raw = String(value || '').trim();
  if (!raw) return fallbackMs;

  if (/^\d+$/.test(raw)) {
    return Number(raw) * 1000;
  }

  const match = raw.match(/^(\d+)\s*([smhd])$/i);
  if (!match) return fallbackMs;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * multipliers[unit];
}

function getAccessExpiresIn() {
  return process.env.JWT_ACCESS_EXPIRES_IN || DEFAULT_ACCESS_EXPIRES_IN;
}

function getRefreshExpiresIn() {
  return process.env.JWT_REFRESH_EXPIRES_IN || process.env.JWT_EXPIRES_IN || DEFAULT_REFRESH_EXPIRES_IN;
}

function getRefreshCookieMaxAgeMs() {
  return parseDurationMs(getRefreshExpiresIn(), SEVEN_DAYS_MS);
}

function getAccessSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured in environment variables');
  }
  return process.env.JWT_SECRET;
}

/**
 * Use an explicit refresh secret when configured, or derive a domain-separated key
 * from JWT_SECRET so access and refresh tokens can never be confused.
 */
function getRefreshSecret() {
  if (process.env.JWT_REFRESH_SECRET) {
    return process.env.JWT_REFRESH_SECRET;
  }
  return crypto
    .createHmac('sha256', getAccessSecret())
    .update('autosphere-refresh-token-key')
    .digest('hex');
}

function signAccessToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      tv: user.tokenVersion ?? 0,
      type: 'access',
    },
    getAccessSecret(),
    { expiresIn: getAccessExpiresIn() }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      tv: user.tokenVersion ?? 0,
      type: 'refresh',
    },
    getRefreshSecret(),
    { expiresIn: getRefreshExpiresIn() }
  );
}

function verifyAccessToken(token) {
  const decoded = jwt.verify(token, getAccessSecret());
  if (decoded.type && decoded.type !== 'access') {
    throw new Error('Invalid access token type');
  }
  return decoded;
}

function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, getRefreshSecret());
  if (decoded.type !== 'refresh') {
    throw new Error('Invalid refresh token type');
  }
  return decoded;
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function createOpaqueTokenPair(ttlMs) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + ttlMs),
  };
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  getRefreshCookieMaxAgeMs,
  hashToken,
  createOpaqueTokenPair,
};
