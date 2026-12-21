const User = require('../models/User');
const { verifyAccessToken } = require('../utils/authTokens');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized: missing Bearer token',
        code: 'TOKEN_MISSING',
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized: missing Bearer token',
        code: 'TOKEN_MISSING',
      });
    }

    const decoded = verifyAccessToken(token);

    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized: user not found or inactive',
        code: 'USER_INACTIVE',
      });
    }

    const tokenVersion = decoded.tv ?? 0;
    const currentVersion = user.tokenVersion ?? 0;
    if (tokenVersion !== currentVersion) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized: session has been revoked',
        code: 'SESSION_REVOKED',
      });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized: invalid or expired token',
      code: 'TOKEN_INVALID',
    });
  }
};

const optionalProtect = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }
    const token = authHeader.slice(7).trim();
    if (!token) return next();

    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.id).select('-password');
    if (user && user.isActive && (decoded.tv ?? 0) === (user.tokenVersion ?? 0)) {
      req.user = user;
    }
  } catch {
    // Public quote remains usable if optional bearer token is absent or expired
  }
  return next();
};

const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: insufficient role permissions',
      code: 'FORBIDDEN',
    });
  }
  return next();
};

module.exports = { protect, optionalProtect, authorize };
