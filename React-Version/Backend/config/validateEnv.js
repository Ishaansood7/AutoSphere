// Fail-fast environment check. Run before the server starts.
// A missing or weak JWT_SECRET must stop boot now, not fail later at the first login attempt.

const MIN_JWT_SECRET_LENGTH = 32;

const validateEnv = () => {
  const errors = [];

  if (!process.env.MONGO_URI) {
    errors.push(
      'MONGO_URI is not set. Copy Backend/.env.example to Backend/.env and set a MongoDB URI.'
    );
  }

  const secret = process.env.JWT_SECRET || '';
  if (!secret) {
    errors.push('JWT_SECRET is not set. Put a long random string in Backend/.env.');
  } else if (secret.length < MIN_JWT_SECRET_LENGTH) {
    errors.push(
      `JWT_SECRET is too short (${secret.length} characters). Use at least ${MIN_JWT_SECRET_LENGTH} random characters.`
    );
  }

  const refreshSecret = process.env.JWT_REFRESH_SECRET || '';
  if (refreshSecret) {
    if (refreshSecret.length < MIN_JWT_SECRET_LENGTH) {
      errors.push(
        `JWT_REFRESH_SECRET is too short (${refreshSecret.length} characters). Use at least ${MIN_JWT_SECRET_LENGTH} random characters.`
      );
    }
    if (secret && refreshSecret === secret) {
      errors.push('JWT_REFRESH_SECRET must be distinct from JWT_SECRET.');
    }
  }

  const clientOriginRaw = String(process.env.CLIENT_ORIGIN || '').trim();
  if (clientOriginRaw.includes('*')) {
    errors.push('CLIENT_ORIGIN cannot contain wildcard (*) when credentials are enabled.');
  }
  if (process.env.NODE_ENV === 'production' && !clientOriginRaw) {
    errors.push('CLIENT_ORIGIN must be set in production for CORS and cookie CSRF protection.');
  }

  const rzpMode = String(process.env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  const rzpKeyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  if (rzpKeyId && rzpMode !== 'live' && !rzpKeyId.startsWith('rzp_test_')) {
    errors.push('RAZORPAY_KEY_ID must be a test key (rzp_test_*) while RAZORPAY_MODE is test.');
  }

  if (errors.length > 0) {
    console.error('AutoSphere cannot start. Fix these environment problems in Backend/.env:');
    errors.forEach((message) => console.error(` - ${message}`));
    process.exit(1);
  }
};

module.exports = validateEnv;
module.exports.MIN_JWT_SECRET_LENGTH = MIN_JWT_SECRET_LENGTH;
