const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

process.env.RAZORPAY_MODE = 'test';
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_autosphere_conc';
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
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');
const { signAccessToken } = require('../utils/authTokens');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let customerToken;
let adminToken;
let orderSeq = 0;
let refundSeq = 0;
const stubPayments = new Map();
const createdBookingIds = [];

function signCheckout(orderId, paymentId) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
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

describe('Phase 8 Concurrency Controls (Bookings, Webhooks, Refunds)', () => {
  before(async () => {
    setGatewayClientForTesting({
      orders: {
        async create({ amount, currency, receipt, notes }) {
          orderSeq += 1;
          return {
            id: `order_conc_${orderSeq}`,
            amount,
            currency,
            receipt,
            notes,
            status: 'created',
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return stubPayments.get(paymentId) || { id: paymentId, status: 'captured' };
        },
        async refund(paymentId, { amount }) {
          refundSeq += 1;
          return {
            id: `rfnd_conc_${refundSeq}`,
            payment_id: paymentId,
            amount,
            status: 'processed',
          };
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
      name: 'Concurrency Customer',
      email: `conc_cust_${tag}@autosphere.test`,
      phone: '9876543210',
      password: 'Password@123',
      role: 'customer',
      isActive: true,
    });
    adminUser = await User.create({
      name: 'Concurrency Admin',
      email: `conc_admin_${tag}@autosphere.test`,
      phone: '9876543211',
      password: 'Password@123',
      role: 'admin',
      isActive: true,
    });
    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);

    testVehicle = await Vehicle.create({
      name: `Concurrency Sedan ${tag}`,
      brand: 'AutoSphere',
      model: 'ConcGT',
      year: 2026,
      category: 'Sedan',
      transmission: 'Automatic',
      fuelType: 'Petrol',
      seats: 5,
      pricePerDay: 3500,
      securityDeposit: 5000,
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

  it('allows exactly 1 success when 5 parallel booking requests target overlapping dates', async () => {
    const start = new Date(Date.now() + 90 * 86400 * 1000).toISOString();
    const end = new Date(Date.now() + 92 * 86400 * 1000).toISOString();

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        apiFetch('/api/bookings', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${customerToken}`,
            'Idempotency-Key': `conc-book-${idx}-${crypto.randomBytes(4).toString('hex')}`,
          },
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
        })
      )
    );

    const successes = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);
    for (const s of successes) {
      createdBookingIds.push(s.data.booking._id);
    }

    assert.equal(successes.length, 1);
    assert.equal(conflicts.length, 4);
  });

  it('deduplicates parallel Razorpay webhooks and prevents refund double-submit over-refunding', async () => {
    const start = new Date(Date.now() + 100 * 86400 * 1000).toISOString();
    const end = new Date(Date.now() + 102 * 86400 * 1000).toISOString();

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
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'Idempotency-Key': `conc-order-${bookingId}`,
      },
      body: JSON.stringify({ bookingId }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.order.id;
    const amountPaise = orderRes.data.order.amountPaise || createBooking.data.booking.totalPrice * 100;
    const gatewayPaymentId = `pay_conc_${Date.now()}`;

    stubPayments.set(gatewayPaymentId, {
      id: gatewayPaymentId,
      order_id: orderId,
      amount: amountPaise,
      status: 'captured',
      method: 'upi',
    });

    // 5 concurrent webhook deliveries with identical event id
    const eventId = `evt_conc_${Date.now()}`;
    const rawWebhook = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: gatewayPaymentId,
            order_id: orderId,
            amount: amountPaise,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const webhookSig = signWebhook(rawWebhook);

    const webhookResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/payments/webhook`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Razorpay-Signature': webhookSig,
            'X-Razorpay-Event-Id': eventId,
          },
          body: rawWebhook,
        }).then((r) => r.status)
      )
    );
    assert.ok(webhookResponses.every((s) => s === 200));

    const paymentAfterWebhook = await Payment.findOne({ orderId });
    assert.ok(paymentAfterWebhook);
    const paymentId = paymentAfterWebhook._id;
    assert.equal(paymentAfterWebhook.status, 'Captured');
    assert.equal(paymentAfterWebhook.rawEventIds.filter((id) => id === eventId).length, 1);
    assert.equal(await Invoice.countDocuments({ booking: bookingId }), 1);

    // 2 concurrent full-refund submits with same Idempotency-Key
    const refundAmount = paymentAfterWebhook.amount;
    const refundKey = `conc-refund-${paymentId}`;
    const refundResults = await Promise.all([
      apiFetch(`/api/payments/${paymentId}/refund`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Idempotency-Key': refundKey,
        },
        body: JSON.stringify({ amount: refundAmount, reason: 'Concurrency refund test' }),
      }),
      apiFetch(`/api/payments/${paymentId}/refund`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Idempotency-Key': refundKey,
        },
        body: JSON.stringify({ amount: refundAmount, reason: 'Concurrency refund test' }),
      }),
    ]);

    assert.ok(refundResults.some((r) => r.status === 200));
    const paymentAfterRefund = await Payment.findById(paymentId);
    assert.equal(paymentAfterRefund.refundedAmount, refundAmount);
    assert.equal(paymentAfterRefund.status, 'Refunded');
  });
});
