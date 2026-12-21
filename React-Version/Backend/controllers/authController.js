const User = require('../models/User');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const KycDocument = require('../models/KycDocument');
const { normalizePhone } = require('../models/User');
const { POLICY_VERSION } = require('../services/legalConfigService');
const {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
  createOpaqueTokenPair,
} = require('../utils/authTokens');
const {
  REFRESH_COOKIE_NAME,
  getPrimaryClientOrigin,
  parseCookies,
  setRefreshCookie,
  clearRefreshCookie,
  verifyCsrfForCookieRequest,
} = require('../utils/cookies');
const {
  getClientIp,
  recordFailedLogin,
  resetLoginAttempts,
} = require('../middleware/rateLimitMiddleware');
const {
  sendVerificationEmail,
  sendPasswordResetEmail,
} = require('../services/emailService');

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'admin123',
  'letmein123',
  'welcome123',
  'autosphere',
]);

const RESTRICTED_SIGNUP_FIELDS = [
  'role',
  'isActive',
  'tokenVersion',
  'emailVerified',
  'emailVerificationTokenHash',
  'passwordResetTokenHash',
];

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isValidEmail(value) {
  return /^\S+@\S+\.\S+$/.test(value);
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (password.length > 128) {
    return 'Password cannot exceed 128 characters';
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return 'Please choose a less common password';
  }
  return null;
}

function buildClientUrl(path, token) {
  const origin = getPrimaryClientOrigin();
  return `${origin}${path}?token=${encodeURIComponent(token)}`;
}

async function sendVerificationSafely(user, rawToken) {
  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      verifyUrl: buildClientUrl('/verify-email', rawToken),
    });
  } catch (err) {
    console.error('Verification email dispatch failed:', err.message);
  }
}

const registerUser = async (req, res) => {
  try {
    const body = req.body || {};

    for (const field of RESTRICTED_SIGNUP_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        return res.status(400).json({
          success: false,
          message: `Field "${field}" cannot be set during registration`,
          code: 'RESTRICTED_FIELD',
        });
      }
    }

    const { name, email, phone, password, termsAccepted, privacyAccepted, consentVersion } = body;

    if (termsAccepted === false || privacyAccepted === false) {
      return res.status(400).json({
        success: false,
        message: 'Separate acceptance of Terms & Conditions and Privacy Policy is required.',
        code: 'CONSENT_REQUIRED',
      });
    }

    if (!name || !email || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, phone, and password are required',
        code: 'VALIDATION_ERROR',
      });
    }

    const trimmedName = String(name).trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 80 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedPhone = normalizePhone(String(phone));
    if (normalizedPhone.length < 7 || normalizedPhone.length > 20 || !/^\+?\d{7,19}$/.test(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Phone number must be 7 to 20 digits (optional leading +)',
        code: 'VALIDATION_ERROR',
      });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
        code: 'WEAK_PASSWORD',
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
        code: 'EMAIL_EXISTS',
      });
    }

    const verification = createOpaqueTokenPair(EMAIL_VERIFY_TTL_MS);
    const now = new Date();
    const version = (typeof consentVersion === 'string' && consentVersion.trim()) || POLICY_VERSION;
    const ip = getClientIp(req);
    const userAgent = String(req.get('user-agent') || '').slice(0, 300);
    const consents = [];
    if (termsAccepted === true) {
      consents.push({
        consentType: 'terms',
        version,
        accepted: true,
        acceptedAt: now,
        ip,
        userAgent,
      });
    }
    if (privacyAccepted === true) {
      consents.push({
        consentType: 'privacy',
        version,
        accepted: true,
        acceptedAt: now,
        ip,
        userAgent,
      });
    }

    const user = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      phone: normalizedPhone,
      password,
      role: 'customer',
      isActive: true,
      tokenVersion: 0,
      emailVerified: false,
      emailVerificationTokenHash: verification.tokenHash,
      emailVerificationExpiresAt: verification.expiresAt,
      consents,
    });

    await sendVerificationSafely(user, verification.rawToken);

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setRefreshCookie(res, refreshToken);

    return res.status(201).json({
      success: true,
      token: accessToken,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('Register error:', err.message);
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
        code: 'EMAIL_EXISTS',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: err.message,
        code: 'VALIDATION_ERROR',
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Server error during registration',
    });
  }
};

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const clientIp = getClientIp(req);
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !user.isActive || !(await user.matchPassword(password))) {
      recordFailedLogin(normalizedEmail, clientIp);
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS',
      });
    }

    resetLoginAttempts(normalizedEmail, clientIp);

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setRefreshCookie(res, refreshToken);

    return res.status(200).json({
      success: true,
      token: accessToken,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Server error during login',
    });
  }
};

const refreshSession = async (req, res) => {
  try {
    const csrfCheck = verifyCsrfForCookieRequest(req);
    if (!csrfCheck.ok) {
      return res.status(403).json({
        success: false,
        message: csrfCheck.message,
        code: 'CSRF_FORBIDDEN',
      });
    }

    const cookies = parseCookies(req.headers.cookie);
    const rawRefreshToken = cookies[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken) {
      return res.status(401).json({
        success: false,
        message: 'No active session found',
        code: 'REFRESH_MISSING',
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(rawRefreshToken);
    } catch {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Session expired. Please sign in again.',
        code: 'REFRESH_INVALID',
      });
    }

    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.isActive || (decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Session expired or revoked. Please sign in again.',
        code: 'SESSION_REVOKED',
      });
    }

    const accessToken = signAccessToken(user);
    const nextRefreshToken = signRefreshToken(user);
    setRefreshCookie(res, nextRefreshToken);

    return res.status(200).json({
      success: true,
      token: accessToken,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('Refresh error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Server error while refreshing session',
    });
  }
};

const logoutUser = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    const rawRefreshToken = cookies[REFRESH_COOKIE_NAME];

    // Enforce CSRF when authenticating the logout via cookie alone.
    if (rawRefreshToken && (!authHeader || !authHeader.startsWith('Bearer '))) {
      const csrfCheck = verifyCsrfForCookieRequest(req);
      if (!csrfCheck.ok) {
        return res.status(403).json({
          success: false,
          message: csrfCheck.message,
          code: 'CSRF_FORBIDDEN',
        });
      }
    }

    let userId = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = verifyAccessToken(authHeader.slice(7).trim());
        userId = decoded.id;
      } catch {
        // Ignore expired/invalid bearer token during logout; still check cookie & clear cookie.
      }
    }

    if (!userId && rawRefreshToken) {
      try {
        const decoded = verifyRefreshToken(rawRefreshToken);
        userId = decoded.id;
      } catch {
        // Ignore invalid refresh cookie; clear cookie anyway.
      }
    }

    if (userId) {
      await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
    }

    clearRefreshCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (err) {
    console.error('Logout error:', err.message);
    clearRefreshCookie(res);
    return res.status(500).json({
      success: false,
      message: 'Server error during logout',
    });
  }
};

const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: req.user.toSafeJSON(),
  });
};

const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
        code: 'VALIDATION_ERROR',
      });
    }

    const user = await User.findOne({ email, isActive: true });
    if (user) {
      const resetPair = createOpaqueTokenPair(PASSWORD_RESET_TTL_MS);
      user.passwordResetTokenHash = resetPair.tokenHash;
      user.passwordResetExpiresAt = resetPair.expiresAt;
      await user.save();

      try {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetUrl: buildClientUrl('/reset-password', resetPair.rawToken),
        });
      } catch (mailErr) {
        console.error('Password reset email dispatch failed:', mailErr.message);
      }
    }

    // Identical response regardless of whether the email exists (no enumeration).
    return res.status(200).json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
    });
  } catch (err) {
    console.error('Forgot password error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to process password reset request',
    });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body || {};

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Reset token is required',
        code: 'VALIDATION_ERROR',
      });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
        code: 'WEAK_PASSWORD',
      });
    }

    const tokenHash = hashToken(token.trim());
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      isActive: true,
    }).select('+password +passwordResetTokenHash +passwordResetExpiresAt');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Password reset link is invalid or has expired',
        code: 'INVALID_RESET_TOKEN',
      });
    }

    user.password = password;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    clearRefreshCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. Please sign in with your new password.',
    });
  } catch (err) {
    console.error('Reset password error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to reset password',
    });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const { token } = req.body || {};
    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Verification token is required',
        code: 'VALIDATION_ERROR',
      });
    }

    const tokenHash = hashToken(token.trim());
    const user = await User.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: new Date() },
      isActive: true,
    }).select('+emailVerificationTokenHash +emailVerificationExpiresAt');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Verification link is invalid or has expired',
        code: 'INVALID_VERIFICATION_TOKEN',
      });
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Email address verified successfully',
      user: user.toSafeJSON(),
    });
  } catch (err) {
    console.error('Verify email error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify email address',
    });
  }
};

const resendVerification = async (req, res) => {
  try {
    if (req.user.emailVerified) {
      return res.status(200).json({
        success: true,
        message: 'Your email address is already verified',
        user: req.user.toSafeJSON(),
      });
    }

    const verification = createOpaqueTokenPair(EMAIL_VERIFY_TTL_MS);
    req.user.emailVerificationTokenHash = verification.tokenHash;
    req.user.emailVerificationExpiresAt = verification.expiresAt;
    await req.user.save();

    await sendVerificationEmail({
      to: req.user.email,
      name: req.user.name,
      verifyUrl: buildClientUrl('/verify-email', verification.rawToken),
    });

    return res.status(200).json({
      success: true,
      message: 'Verification email sent. Please check your inbox.',
    });
  } catch (err) {
    console.error('Resend verification error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to send verification email',
    });
  }
};

// GET /api/auth/me/export — DPDP portable user data export
const exportMyData = async (req, res) => {
  try {
    const [bookings, payments, invoices, kycDocs] = await Promise.all([
      Booking.find({ user: req.user._id }).populate('vehicle', 'name brand model registrationNumber'),
      Payment.find({ user: req.user._id }),
      Invoice.find({ user: req.user._id }),
      KycDocument.find({ user: req.user._id }),
    ]);

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      policyVersion: POLICY_VERSION,
      account: req.user.toSafeJSON(),
      kycDocuments: kycDocs.map((d) => d.toSafeJSON()),
      bookings,
      payments: payments.map((p) => p.toSafeJSON()),
      invoices,
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="autosphere-data-export.json"');
    return res.status(200).send(JSON.stringify(exportPayload, null, 2));
  } catch (err) {
    console.error('Export user data error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to export user data',
    });
  }
};

// DELETE /api/auth/me — DPDP soft-delete & PII anonymization
const deleteMyAccount = async (req, res) => {
  try {
    const { password } = req.body || {};
    const userWithPassword = await User.findById(req.user._id).select('+password');
    if (!userWithPassword || !userWithPassword.isActive) {
      return res.status(404).json({
        success: false,
        message: 'Account not found or already deleted',
      });
    }

    const passwordMatches = await userWithPassword.matchPassword(String(password || ''));
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect password. Account deletion cancelled.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const blockingBookings = await Booking.countDocuments({
      user: userWithPassword._id,
      status: { $in: ['Pending', 'Confirmed', 'Active'] },
    });

    if (blockingBookings > 0) {
      return res.status(409).json({
        success: false,
        message:
          'Cannot delete account while you have Pending, Confirmed, or Active bookings. Cancel or complete them first.',
        code: 'ACTIVE_BOOKINGS_EXIST',
      });
    }

    const now = new Date();
    userWithPassword.name = 'Deleted User';
    userWithPassword.email = `deleted_${userWithPassword._id.toString()}@anonymized.local`;
    userWithPassword.phone = '0000000000';
    userWithPassword.isActive = false;
    userWithPassword.deletedAt = now;
    userWithPassword.tokenVersion = (userWithPassword.tokenVersion ?? 0) + 1;
    userWithPassword.emailVerificationTokenHash = null;
    userWithPassword.passwordResetTokenHash = null;
    await userWithPassword.save();

    await KycDocument.updateMany(
      { user: userWithPassword._id, status: { $ne: 'Purged' } },
      {
        $set: {
          status: 'Purged',
          purgedAt: now,
          encryptedPayload: null,
          documentNumberEncrypted: null,
        },
      }
    );

    clearRefreshCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Your account has been deactivated and personal identifiers have been anonymized.',
      deletedAt: now.toISOString(),
    });
  } catch (err) {
    console.error('Delete account error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete account',
    });
  }
};

module.exports = {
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
};
