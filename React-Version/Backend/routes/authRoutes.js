const express = require('express');
const {
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  getMe,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
  exportMyData,
  deleteMyAccount,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  registerBodySchema,
  loginBodySchema,
  forgotPasswordBodySchema,
  resetPasswordBodySchema,
  verifyEmailBodySchema,
  optionalEmptyBodySchema,
  deleteAccountBodySchema,
} = require('../validators/authSchemas');
const {
  FIFTEEN_MINUTES_MS,
  checkLoginLockout,
  createRateLimiter,
  getClientIp,
} = require('../middleware/rateLimitMiddleware');

const router = express.Router();

const registerLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 30,
  keyPrefix: 'auth:register',
  message: 'Too many registration attempts. Please try again later.',
});

const refreshLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 60,
  keyPrefix: 'auth:refresh',
  message: 'Too many session refresh requests. Please try again later.',
});

const forgotPasswordIpLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 25,
  keyPrefix: 'auth:forgot:ip',
  message: 'Too many password reset requests. Please try again later.',
});

const forgotPasswordEmailLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 5,
  keyPrefix: 'auth:forgot:email',
  keyGenerator: (req) => `${String(req.body?.email || '').trim().toLowerCase() || 'unknown'}::${getClientIp(req)}`,
  message: 'Too many password reset requests for this email. Please wait 15 minutes.',
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 15,
  keyPrefix: 'auth:reset',
  message: 'Too many password reset attempts. Please try again later.',
});

const verifyEmailLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 20,
  keyPrefix: 'auth:verify',
  message: 'Too many verification attempts. Please try again later.',
});

const resendVerificationLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 5,
  keyPrefix: 'auth:resend-verify',
  keyGenerator: (req) => String(req.user?._id || getClientIp(req)),
  message: 'Too many verification email requests. Please wait 15 minutes.',
});

router.post('/register', registerLimiter, validate({ body: registerBodySchema }), registerUser);
router.post('/login', checkLoginLockout, validate({ body: loginBodySchema }), loginUser);
router.post('/refresh', refreshLimiter, validate({ body: optionalEmptyBodySchema }), refreshSession);
router.post('/logout', validate({ body: optionalEmptyBodySchema }), logoutUser);
router.get('/me', protect, getMe);
router.get('/me/export', protect, exportMyData);
router.delete('/me', protect, validate({ body: deleteAccountBodySchema }), deleteMyAccount);
router.post(
  '/forgot-password',
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  validate({ body: forgotPasswordBodySchema }),
  forgotPassword
);
router.post('/reset-password', resetPasswordLimiter, validate({ body: resetPasswordBodySchema }), resetPassword);
router.post('/verify-email', verifyEmailLimiter, validate({ body: verifyEmailBodySchema }), verifyEmail);
router.post(
  '/resend-verification',
  protect,
  resendVerificationLimiter,
  validate({ body: optionalEmptyBodySchema }),
  resendVerification
);

module.exports = router;
