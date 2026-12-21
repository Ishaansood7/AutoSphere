const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

process.env.RAZORPAY_MODE = 'test';
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_autosphere_p10';
process.env.RAZORPAY_KEY_SECRET =
  process.env.RAZORPAY_KEY_SECRET || 'test_secret_key_for_hmac_verification_32';
process.env.RAZORPAY_WEBHOOK_SECRET =
  process.env.RAZORPAY_WEBHOOK_SECRET || 'test_webhook_secret_for_raw_body_hmac';

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const { setGatewayClientForTesting } = require('../services/razorpayService');
const { reconcileStaleOrders } = require('../services/paymentReconcileService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let customerToken;
let adminToken;
let orderSeq = 0;
const stubOrderPayments = new Map();
const createdBookingIds = [];

function signCheckout(orderId, paymentId) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

async function apiFetch(route, options = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

describe('Phase 10 Real-World Edge Cases', () => {
  before(async () => {
    setGatewayClientForTesting({
      orders: {
        async create({ amount, currency, receipt, notes }) {
          orderSeq += 1;
          return {
            id: `order_p10_${orderSeq}`,
            amount,
            currency,
            receipt,
            notes,
            status: 'created',
          };
        },
        async fetchPayments(orderId) {
          return { items: stubOrderPayments.get(orderId) || [] };
        },
      },
      payments: {
        async fetch(paymentId) {
          return { id: paymentId, status: 'captured', method: 'upi' };
        },
        async refund(paymentId, { amount }) {
          return { id: `rfnd_auto_${Date.now()}`, payment_id: paymentId, amount, status: 'processed' };
        },
      },
    });

    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const tag = crypto.randomBytes(4).toString('hex');
    customerUser = await User.create({
      name: 'Phase10 Driver',
      email: `p10_cust_${tag}@autosphere.test`,
      phone: '9876543222',
      password: 'Password@123',
      role: 'customer',
      isActive: true,
    });
    adminUser = await User.create({
      name: 'Phase10 Admin',
      email: `p10_admin_${tag}@autosphere.test`,
      phone: '9876543223',
      password: 'Password@123',
      role: 'admin',
      isActive: true,
    });
    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);

    testVehicle = await Vehicle.create({
      name: `Phase10 SUV ${tag}`,
      brand: 'AutoSphere',
      model: 'EdgeX',
      year: 2026,
      category: 'SUV',
      transmission: 'Automatic',
      fuelType: 'Diesel',
      seats: 5,
      pricePerDay: 4000,
      deposit: 5000,
      image: '/Assets/Img/placeholder-car.jpg',
      location: 'Ludhiana Hub',
      locations: ['Ludhiana Hub'],
      available: true,
      status: 'Available',
    });
  });

  after(async () => {
    setGatewayClientForTesting(null);
    clearAllRateLimits();
    if (createdBookingIds.length > 0) {
      await Invoice.deleteMany({ booking: { $in: createdBookingIds } });
      await Payment.deleteMany({ booking: { $in: createdBookingIds } });
      await Booking.deleteMany({ _id: { $in: createdBookingIds } });
    }
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id });
    if (customerUser?._id) await User.deleteOne({ _id: customerUser._id });
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id });
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('blocks silent confirmation with 409 when payment arrives after hold was cancelled', async () => {
    const start = new Date(Date.now() + 180 * 86400 * 1000).toISOString();
    const end = new Date(Date.now() + 182 * 86400 * 1000).toISOString();

    const createBooking = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: String(testVehicle._id),
        pickupDate: start,
        returnDate: end,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        protectionPlan: 'basic',
        addons: [],
        termsAccepted: true,
      }),
    });
    assert.equal(createBooking.status, 201);
    const bookingId = createBooking.data.booking._id;
    createdBookingIds.push(bookingId);

    const orderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.order.id;

    // Simulate hold expiry job cancelling the booking while customer was in checkout
    await Booking.updateOne({ _id: bookingId }, { $set: { status: 'Cancelled' } });

    const rzpPayId = `pay_late_${Date.now()}`;
    const verifyRes = await apiFetch('/api/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId,
        razorpay_order_id: orderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: signCheckout(orderId, rzpPayId),
      }),
    });
    assert.equal(verifyRes.status, 409);
    assert.equal(verifyRes.data.code, 'HOLD_EXPIRED_AUTO_REFUNDED');

    const refreshed = await Booking.findById(bookingId);
    assert.equal(refreshed.status, 'Cancelled');
    assert.equal(refreshed.paymentStatus, 'Refunded');

    const refundedPay = await Payment.findOne({ orderId });
    assert.equal(refundedPay.status, 'Refunded');
    assert.equal(refundedPay.refunds.length, 1);
  });

  it('reconciles timed-out checkout by orderId, protects maintenance with future bookings, settles deposit, and exports evidence pack', async () => {
    const start = new Date(Date.now() + 190 * 86400 * 1000).toISOString();
    const end = new Date(Date.now() + 192 * 86400 * 1000).toISOString();

    const createBooking = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: String(testVehicle._id),
        pickupDate: start,
        returnDate: end,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        protectionPlan: 'basic',
        addons: [],
        termsAccepted: true,
      }),
    });
    assert.equal(createBooking.status, 201);
    const bookingId = createBooking.data.booking._id;
    createdBookingIds.push(bookingId);

    const orderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.order.id;
    const paymentDoc = await Payment.findOne({ orderId });

    // Simulate gateway timeout where charge actually succeeded on Razorpay
    stubOrderPayments.set(orderId, [
      { id: `pay_rec_${Date.now()}`, status: 'captured', method: 'card' },
    ]);

    const recRes = await apiFetch(`/api/payments/${paymentDoc._id}/reconcile`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(recRes.status, 200);
    assert.equal(recRes.data.reconciled, true);
    assert.equal(recRes.data.booking.status, 'Confirmed');
    assert.equal(recRes.data.booking.paymentStatus, 'Paid');
    assert.equal(recRes.data.booking.depositStatus, 'Held');

    // Scheduled reconciliation job runs cleanly even with 0 stale orders
    const jobRes = await reconcileStaleOrders({ minAgeMs: 0 });
    assert.equal(typeof jobRes.checked, 'number');

    // Moving vehicle to Maintenance with future Confirmed booking is blocked (409) unless forced
    const blockedMaint = await apiFetch(`/api/vehicles/${testVehicle._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Maintenance' }),
    });
    assert.equal(blockedMaint.status, 409);
    assert.equal(blockedMaint.data.code, 'VEHICLE_HAS_FUTURE_BOOKINGS');
    assert.equal(blockedMaint.data.conflictingBookingCount, 1);

    const forcedMaint = await apiFetch(`/api/vehicles/${testVehicle._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Maintenance', forceMaintenance: true }),
    });
    assert.equal(forcedMaint.status, 200);
    assert.equal(forcedMaint.data.vehicle.status, 'Maintenance');

    // Admin submits QC Damage Report photo for the bumper scuff before charging damageFee
    const dmgRes = await apiFetch(`/api/admin/bookings/${bookingId}/damage-report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        otherDamages: [
          {
            label: 'Rear Bumper',
            photoUrl: '/Assets/Img/bumper-scuff-test.webp',
            reason: 'Minor bumper scuff',
            repairCostInr: 1200,
          },
        ],
      }),
    });
    assert.equal(dmgRes.status, 200);

    // Admin settles late/fuel/damage charges against security deposit
    const settleRes = await apiFetch(`/api/admin/bookings/${bookingId}/settlement`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        lateFee: 500,
        fuelFee: 300,
        damageFee: 1200,
        tollOrFineFee: 200,
        inspectionPassed: true,
        notes: 'Minor bumper scuff + FASTag toll',
      }),
    });
    assert.equal(settleRes.status, 200);
    assert.equal(settleRes.data.settlement.totalPendingCharges, 2200);
    assert.equal(settleRes.data.settlement.settlementPaymentStatus, 'Pending');

    const refundRes = await apiFetch(`/api/admin/bookings/${bookingId}/refund-deposit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ forceDeduct: true }),
    });
    assert.equal(refundRes.status, 200);
    assert.equal(refundRes.data.settlement.depositDeducted, 2200);
    assert.equal(refundRes.data.settlement.depositRefunded, 2800);
    assert.equal(refundRes.data.booking.depositStatus, 'PartiallyDeducted');

    // Non-admin blocked from evidence pack; admin retrieves full pack
    const custPack = await apiFetch(`/api/admin/bookings/${bookingId}/evidence-pack`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(custPack.status, 403);

    const adminPack = await apiFetch(`/api/admin/bookings/${bookingId}/evidence-pack`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminPack.status, 200);
    assert.equal(adminPack.data.evidencePack.booking._id, bookingId);
    assert.equal(adminPack.data.evidencePack.payments.length, 1);
    assert.equal(adminPack.data.evidencePack.invoices.length, 1);
    assert.ok(adminPack.data.evidencePack.auditTrail.length >= 1);
  });
});
