const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { paymentLimiter } = require('../middleware/rateLimitMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
  paymentOrderBodySchema,
  paymentVerifyBodySchema,
  paymentRefundBodySchema,
  invoiceQuerySchema,
} = require('../validators/paymentSchemas');
const {
  createPaymentOrder,
  verifyPayment,
  handleWebhook,
  refundPayment,
  getMyPayments,
  getPaymentInvoice,
  reconcilePaymentByOrder,
} = require('../controllers/paymentController');

const router = express.Router();

// Gateway webhook (raw body parsed in server.js before express.json; HMAC signature verified)
router.post('/webhook', handleWebhook);

// Authenticated customer & admin payment routes
router.post(
  '/order',
  protect,
  authorize('customer', 'admin'),
  paymentLimiter,
  validate({ body: paymentOrderBodySchema }),
  createPaymentOrder
);
router.post(
  '/verify',
  protect,
  authorize('customer', 'admin'),
  paymentLimiter,
  validate({ body: paymentVerifyBodySchema }),
  verifyPayment
);
router.get('/me', protect, authorize('customer', 'admin'), getMyPayments);
router.get(
  '/:id/invoice',
  protect,
  authorize('customer', 'admin'),
  validate({ params: idParamSchema, query: invoiceQuerySchema }),
  getPaymentInvoice
);
router.post(
  '/:id/reconcile',
  protect,
  authorize('customer', 'admin'),
  paymentLimiter,
  validate({ params: idParamSchema }),
  reconcilePaymentByOrder
);

// Admin refund endpoint
router.post(
  '/:id/refund',
  protect,
  authorize('admin'),
  paymentLimiter,
  validate({ params: idParamSchema, body: paymentRefundBodySchema }),
  refundPayment
);

module.exports = router;
