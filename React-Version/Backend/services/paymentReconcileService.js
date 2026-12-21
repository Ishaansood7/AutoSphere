const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const {
  getRazorpayCredentials,
  fetchRazorpayOrderPayments,
} = require('./razorpayService');
const { synchronizePaymentCapture } = require('../controllers/paymentController');
const logger = require('./logger');

let reconcileTimer = null;

async function reconcileStaleOrders({ minAgeMs = 90_000, maxAgeMs = 24 * 60 * 60 * 1000, limit = 25 } = {}) {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    return { checked: 0, reconciled: 0, skipped: 'gateway_unconfigured' };
  }

  const now = Date.now();
  const staleBefore = new Date(now - minAgeMs);
  const staleAfter = new Date(now - maxAgeMs);

  const candidates = await Payment.find({
    status: { $in: ['Created', 'Authorized'] },
    createdAt: { $lte: staleBefore, $gte: staleAfter },
  })
    .sort({ createdAt: 1 })
    .limit(limit);

  let reconciled = 0;
  for (const payment of candidates) {
    try {
      const orderPayments = await fetchRazorpayOrderPayments(payment.orderId);
      const items = Array.isArray(orderPayments?.items) ? orderPayments.items : [];
      const captured = items.find((item) => item.status === 'captured');
      if (!captured) continue;

      const booking = await Booking.findById(payment.booking).populate('vehicle');
      await synchronizePaymentCapture({
        payment,
        booking,
        paymentId: captured.id,
        method: captured.method || '',
        source: 'job:reconcile_stale_order',
      });
      reconciled += 1;
    } catch (err) {
      logger.warn('payment.reconcile_job_item_error', {
        paymentId: payment._id.toString(),
        orderId: payment.orderId,
        code: err.code || 'RECONCILE_ITEM_ERROR',
        message: err.message,
      });
    }
  }

  return { checked: candidates.length, reconciled };
}

function startPaymentReconcileJob(intervalMs = 120_000) {
  if (reconcileTimer) return reconcileTimer;
  reconcileTimer = setInterval(() => {
    void reconcileStaleOrders();
  }, intervalMs);
  if (typeof reconcileTimer.unref === 'function') {
    reconcileTimer.unref();
  }
  return reconcileTimer;
}

function stopPaymentReconcileJob() {
  if (reconcileTimer) {
    clearInterval(reconcileTimer);
    reconcileTimer = null;
  }
}

module.exports = {
  reconcileStaleOrders,
  startPaymentReconcileJob,
  stopPaymentReconcileJob,
};
