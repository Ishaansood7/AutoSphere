const logger = require('../services/logger');
const { notifyOperationalAlert } = require('../services/observabilityService');

class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', errors = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    if (errors) this.errors = errors;
  }
}

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    message: `Endpoint not found: ${req.method} ${String(req.originalUrl || req.url).split('?')[0]}`,
    code: 'ROUTE_NOT_FOUND',
    requestId: req.id,
  });
}

function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  // Malformed JSON payload from express.json
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: 'Invalid JSON payload',
      code: 'INVALID_JSON',
      requestId: req.id,
    });
  }

  // Request payload exceeded configured size limit
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Request payload too large',
      code: 'PAYLOAD_TOO_LARGE',
      requestId: req.id,
    });
  }

  // Mongoose CastError (invalid ObjectId or field cast)
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid identifier or field format',
      code: 'INVALID_IDENTIFIER',
      requestId: req.id,
    });
  }

  // Mongoose validation failure
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      errors,
      requestId: req.id,
    });
  }

  // Mongo unique index duplicate key
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'A record with the provided unique value already exists',
      code: 'DUPLICATE_RESOURCE',
      requestId: req.id,
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const isProd = process.env.NODE_ENV === 'production';

  if (statusCode >= 500) {
    const safePath = String(req.originalUrl || req.url || '').split('?')[0];
    logger.error('http.unhandled_error', {
      requestId: req.id,
      statusCode,
      code: err.code || 'INTERNAL_ERROR',
      message: err.message,
      path: safePath,
      ...(isProd ? {} : { stack: err.stack }),
    });
    void notifyOperationalAlert('http.unhandled_error', {
      requestId: req.id,
      statusCode,
      code: err.code || 'INTERNAL_ERROR',
      path: safePath,
    });
  }

  return res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && isProd ? 'Internal server error' : err.message || 'Internal server error',
    code: err.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
    ...(Array.isArray(err.errors) && err.errors.length > 0 ? { errors: err.errors } : {}),
    requestId: req.id,
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
