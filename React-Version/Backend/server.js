const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
require('dotenv').config();

const { getHealthMetrics, notifyOperationalAlert } = require('./services/observabilityService');
const { connectDB, closeDB } = require('./config/db');
const validateEnv = require('./config/validateEnv');
const logger = require('./services/logger');
const { getAllowedOrigins } = require('./utils/cookies');
const { startHoldExpiryJob, stopHoldExpiryJob } = require('./services/holdExpiryService');
const { startKycRetentionJob, stopKycRetentionJob } = require('./services/kycService');
const {
  startPaymentReconcileJob,
  stopPaymentReconcileJob,
} = require('./services/paymentReconcileService');
const requestContextMiddleware = require('./middleware/requestIdMiddleware');
const { sanitizeRequestMiddleware } = require('./middleware/sanitizeMiddleware');
const { globalApiLimiter } = require('./middleware/rateLimitMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const contactRoutes = require('./routes/contactRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const kycRoutes = require('./routes/kycRoutes');
const legalRoutes = require('./routes/legalRoutes');
const growthRoutes = require('./routes/growthRoutes');
const hubRoutes = require('./routes/hubRoutes');

// Stop at once if required configuration is missing or weak
validateEnv();

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
if (process.env.TRUST_PROXY !== undefined && process.env.TRUST_PROXY !== '') {
  const trustProxyVal = process.env.TRUST_PROXY === 'true'
    ? 1
    : /^\d+$/.test(process.env.TRUST_PROXY)
      ? Number(process.env.TRUST_PROXY)
      : process.env.TRUST_PROXY;
  app.set('trust proxy', trustProxyVal);
}
if (process.env.TRUST_PROXY) {
  app.set(
    'trust proxy',
    process.env.TRUST_PROXY === 'true' ? 1 : Number(process.env.TRUST_PROXY) || 1
  );
}

const allowedOrigins = getAllowedOrigins();

app.use(requestContextMiddleware);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https:',
          'http://localhost:*',
          'http://127.0.0.1:*',
        ],
        connectSrc: [
          "'self'",
          'https://api.razorpay.com',
          'https://lumberjack.razorpay.com',
          ...allowedOrigins,
        ],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
      },
    },
    hsts:
      process.env.NODE_ENV === 'production'
        ? { maxAge: 15552000, includeSubDomains: true }
        : false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Idempotency-Key',
      'X-Idempotency-Key',
      'X-Request-Id',
    ],
  })
);

// Preserve exact raw request buffer for Razorpay webhook HMAC verification before JSON parsing.
app.use('/api/payments/webhook', express.raw({ type: 'application/json', limit: '256kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(sanitizeRequestMiddleware);
app.use('/api', globalApiLimiter);

// Health check
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'AutoSphere API is running!',
    requestId: req.id,
  });
});

app.get('/api/health', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const metrics = getHealthMetrics();
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: dbReady ? 'ok' : 'degraded',
    service: 'autosphere-api',
    environment: process.env.NODE_ENV || 'development',
    database: dbReady ? 'connected' : 'disconnected',
    uptimeSeconds: metrics.uptimeSeconds,
    metrics,
    timestamp: new Date().toISOString(),
    requestId: req.id,
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/kyc', kycRoutes);
app.use('/api/legal', legalRoutes);
app.use('/api/growth', growthRoutes);
app.use('/api/hubs', hubRoutes);

// 404 fallback + unified central error contract
app.use('/api', notFoundHandler);
app.use(errorHandler);

const startServer = async () => {
  try {
    await connectDB();
    startHoldExpiryJob();
    startKycRetentionJob();
    startPaymentReconcileJob();

    const server = app.listen(PORT, () => {
      logger.info('server.started', {
        port: PORT,
        nodeEnv: process.env.NODE_ENV || 'development',
      });
    });

    const shutdown = (signal) => {
      logger.info('server.shutting_down', { signal });
      stopHoldExpiryJob();
      stopKycRetentionJob();
      stopPaymentReconcileJob();
      const forceExitTimer = setTimeout(() => {
        logger.error('server.forced_exit_timeout');
        process.exit(1);
      }, 10_000);
      forceExitTimer.unref();

      server.close(async () => {
        try {
          await closeDB();
        } finally {
          clearTimeout(forceExitTimer);
          process.exit(0);
        }
      });
    };
    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    logger.error('server.startup_failed', { message: error.message });
    await notifyOperationalAlert('server.startup_failed', { message: error.message });
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = app;
