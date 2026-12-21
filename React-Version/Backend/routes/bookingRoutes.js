const express = require('express');
const { protect, optionalProtect, authorize } = require('../middleware/authMiddleware');
const { bookingCreateLimiter } = require('../middleware/rateLimitMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
  bookingQuoteSchema,
  bookingCreateBodySchema,
  bookingIdQuoteQuerySchema,
  bookingCancelBodySchema,
  bookingExtendBodySchema,
  bookingStatusBodySchema,
} = require('../validators/bookingSchemas');
const { getBookingDamageReport } = require('../controllers/damageReportController');
const {
  getBookingQuote,
  getBookingByIdQuote,
  createBooking,
  getMyBookings,
  getBookingById,
  getBookingAgreement,
  getBookingTelemetry,
  cancelBooking,
  extendBooking,
  updateBookingStatus,
} = require('../controllers/bookingController');

const router = express.Router();

// Pre-checkout live quote calculation (optional auth applies member loyalty tier)
router.get('/quote', optionalProtect, validate({ query: bookingQuoteSchema }), getBookingQuote);
router.post('/quote', optionalProtect, validate({ body: bookingQuoteSchema }), getBookingQuote);

// Authenticated customer & admin booking routes (IDOR-free: identity derived from JWT)
router.post(
  '/',
  protect,
  authorize('customer', 'admin'),
  bookingCreateLimiter,
  validate({ body: bookingCreateBodySchema }),
  createBooking
);
router.get('/me', protect, authorize('customer', 'admin'), getMyBookings);
router.get('/:id', protect, authorize('customer', 'admin'), validate({ params: idParamSchema }), getBookingById);
router.get('/:id/agreement', protect, authorize('customer', 'admin'), validate({ params: idParamSchema }), getBookingAgreement);
router.get('/:id/telemetry', protect, authorize('customer', 'admin'), validate({ params: idParamSchema }), getBookingTelemetry);
router.get('/:id/damage-report', protect, authorize('customer', 'admin'), validate({ params: idParamSchema }), getBookingDamageReport);
router.get(
  '/:id/quote',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, query: bookingIdQuoteQuerySchema }),
  getBookingByIdQuote
);
router.post(
  '/:id/cancel',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, body: bookingCancelBodySchema }),
  cancelBooking
);
router.patch(
  '/:id/cancel',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, body: bookingCancelBodySchema }),
  cancelBooking
);
router.post(
  '/:id/extend',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, body: bookingExtendBodySchema }),
  extendBooking
);
router.patch(
  '/:id/extend',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, body: bookingExtendBodySchema }),
  extendBooking
);

// Admin booking state transition endpoint
router.patch(
  '/:id/status',
  protect,
  authorize('admin'),
  validate({ params: idParamSchema, body: bookingStatusBodySchema }),
  updateBookingStatus
);

module.exports = router;
