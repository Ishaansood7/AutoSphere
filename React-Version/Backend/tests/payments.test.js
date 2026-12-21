const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Configure deterministic Razorpay test-mode keys for isolated payment integration testing.
process.env.RAZORPAY_MODE = 'test';
process.env.RAZORPAY_KEY_ID = 'rzp_test_autosphere123';
process.env.RAZORPAY_KEY_SECRET = 'test_secret_key_for_hmac_verification_32';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_for_raw_body_hmac';

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const {
  getRazorpayCredentials,
  setGatewayClientForTesting,
} = require('../services/razorpayService');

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

describe('Phase 3 Razorpay Test-Mode Payments, Webhooks, Refunds & Invoices', () => {
  before(async () => {
    setGatewayClientForTesting({
      orders: {
        async create({ amount, currency, receipt, notes }) {
          orderSeq += 1;
          return {
            id: `order_test_${Date.now()}_${orderSeq}`,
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
          return stubPayments.get(paymentId) || null;
        },
        async refund(paymentId, { amount, notes }) {
          refundSeq += 1;
          return {
            id: `rfnd_test_${Date.now()}_${refundSeq}`,
            payment_id: paymentId,
            amount,
            notes,
            status: 'processed',
          };
        },
      },
    });

    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const tag = crypto.randomBytes(4).toString('hex');
    customerUser = await User.create({
      name: 'Razorpay Customer',
      email: `rzp_cust_${tag}@autosphere.test`,
      phone: '9876543210',
      password: 'StrongPassword@123',
      role: 'customer',
      isActive: true,
    });
    adminUser = await User.create({
      name: 'Razorpay Admin',
      email: `rzp_admin_${tag}@autosphere.test`,
      phone: '9999999999',
      password: 'StrongPassword@123',
      role: 'admin',
      isActive: true,
    });
    testVehicle = await Vehicle.create({
      name: `Razorpay Test Car ${tag}`,
      brand: 'Hyundai',
      model: 'Creta',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10RZ${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Petrol',
      seats: 5,
      pricePerDay: 3500,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80',
      available: true,
    });

    const custLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: customerUser.email, password: 'StrongPassword@123' }),
    });
    customerToken = custLogin.data.token;

    const admLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: adminUser.email, password: 'StrongPassword@123' }),
    });
    adminToken = admLogin.data.token;
  });

  after(async () => {
    setGatewayClientForTesting(null);
    if (testVehicle) {
      const bookings = await Booking.find({ vehicle: testVehicle._id }).distinct('_id');
      await Invoice.deleteMany({ booking: { $in: bookings } });
      await Payment.deleteMany({ booking: { $in: bookings } });
      await Booking.deleteMany({ _id: { $in: bookings } });
      await Vehicle.deleteOne({ _id: testVehicle._id });
    }
    if (customerUser || adminUser) {
      const ids = [customerUser?._id, adminUser?._id].filter(Boolean);
      await User.deleteMany({ _id: { $in: ids } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('rejects live Razorpay keys when locked in test mode', () => {
    const prevKey = process.env.RAZORPAY_KEY_ID;
    process.env.RAZORPAY_KEY_ID = 'rzp_live_forbidden_key';
    try {
      assert.throws(() => getRazorpayCredentials(), /test mode/i);
    } finally {
      process.env.RAZORPAY_KEY_ID = prevKey;
    }
  });

  it('creates server-priced order, rejects invalid signature, verifies valid payment, and issues atomic invoice', async () => {
    const pickupDate = new Date(Date.now() + 95 * 24 * 3600 * 1000).toISOString();
    const returnDate = new Date(Date.now() + 97 * 24 * 3600 * 1000).toISOString();

    const bookingRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate,
        returnDate,
        pickupLocation: 'Ludhiana Hub',
      }),
    });
    assert.equal(bookingRes.status, 201);
    const booking = bookingRes.data.booking;
    assert.equal(booking.status, 'Pending');

    // Amount tampering rejected
    const tamperRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId: booking._id, amount: 1 }),
    });
    assert.equal(tamperRes.status, 400);

    // Valid order creation uses booking.totalPrice in integer paise
    const orderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'Idempotency-Key': `ord_key_${booking._id}`,
      },
      body: JSON.stringify({ bookingId: booking._id }),
    });
    const expectedCheckoutTotal = booking.priceBreakdown.grandTotalWithDeposit;
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.order.amount, expectedCheckoutTotal);
    assert.equal(orderRes.data.order.amountPaise, expectedCheckoutTotal * 100);
    assert.equal(orderRes.data.keyId, 'rzp_test_autosphere123');

    const orderId = orderRes.data.order.id;
    const rzpPaymentId = `pay_test_${Date.now()}_1`;
    stubPayments.set(rzpPaymentId, {
      id: rzpPaymentId,
      order_id: orderId,
      amount: expectedCheckoutTotal * 100,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });

    // Invalid signature must fail without confirming booking
    const badVerify = await apiFetch('/api/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId: booking._id,
        razorpay_order_id: orderId,
        razorpay_payment_id: rzpPaymentId,
        razorpay_signature: 'deadbeef'.repeat(8),
      }),
    });
    assert.equal(badVerify.status, 400);

    // Valid signature confirms booking, captures payment, and issues sequential invoice
    const okVerify = await apiFetch('/api/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId: booking._id,
        razorpay_order_id: orderId,
        razorpay_payment_id: rzpPaymentId,
        razorpay_signature: signCheckout(orderId, rzpPaymentId),
      }),
    });
    assert.equal(okVerify.status, 200);
    assert.equal(okVerify.data.payment.status, 'Captured');
    assert.equal(okVerify.data.booking.status, 'Confirmed');
    assert.equal(okVerify.data.booking.paymentStatus, 'Paid');
    assert.ok(okVerify.data.invoice.invoiceNumber.startsWith('AS-INV-'));

    // Invoice HTML download works with owner token
    const htmlRes = await fetch(
      `${baseUrl}/api/payments/${okVerify.data.invoice._id}/invoice?format=html`,
      { headers: { Authorization: `Bearer ${customerToken}` } }
    );
    assert.equal(htmlRes.status, 200);
    const htmlBody = await htmlRes.text();
    assert.ok(htmlBody.includes(okVerify.data.invoice.invoiceNumber));
  });

  it('verifies raw-body webhooks, deduplicates replays, ignores late payment.failed, and processes idempotent partial/full refunds', async () => {
    const pickupDate = new Date(Date.now() + 102 * 24 * 3600 * 1000).toISOString();
    const returnDate = new Date(Date.now() + 104 * 24 * 3600 * 1000).toISOString();

    const bookingRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate,
        returnDate,
        pickupLocation: 'Ludhiana Hub',
      }),
    });
    assert.equal(bookingRes.status, 201);
    const booking = bookingRes.data.booking;

    const orderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId: booking._id }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.data.order.id;
    const paymentDbId = orderRes.data.payment.id;
    const rzpPaymentId = `pay_test_${Date.now()}_2`;

    const capturePayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: rzpPaymentId,
            order_id: orderId,
            amount: booking.priceBreakdown.grandTotalWithDeposit * 100,
            currency: 'INR',
            method: 'card',
            status: 'captured',
          },
        },
      },
    });

    // Tampered webhook signature rejected
    const badWh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': 'bad-signature',
      },
      body: capturePayload,
    });
    assert.equal(badWh.status, 400);

    // Valid webhook captures payment and confirms booking
    const okWh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signWebhook(capturePayload),
        'X-Razorpay-Event-Id': `evt_cap_${orderId}`,
      },
      body: capturePayload,
    });
    assert.equal(okWh.status, 200);
    const whBody = await okWh.json();
    assert.equal(whBody.paymentStatus, 'Captured');

    // Duplicate webhook replay is idempotent
    const dupWh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signWebhook(capturePayload),
        'X-Razorpay-Event-Id': `evt_cap_${orderId}`,
      },
      body: capturePayload,
    });
    assert.equal(dupWh.status, 200);
    assert.equal((await dupWh.json()).duplicate, true);

    // Out-of-order payment.failed arrives after capture -> must NOT downgrade Captured
    const lateFailPayload = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: rzpPaymentId,
            order_id: orderId,
            error_description: 'Delayed failure event',
          },
        },
      },
    });
    const lateFailRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signWebhook(lateFailPayload),
        'X-Razorpay-Event-Id': `evt_fail_${orderId}`,
      },
      body: lateFailPayload,
    });
    assert.equal(lateFailRes.status, 200);
    assert.equal((await lateFailRes.json()).paymentStatus, 'Captured');

    // Non-admin refund rejected
    const custRefund = await apiFetch(`/api/payments/${paymentDbId}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ reason: 'Not authorized' }),
    });
    assert.equal(custRefund.status, 403);

    // Admin partial refund with idempotency key
    const partialAmount = 1000;
    const partRefund = await apiFetch(`/api/payments/${paymentDbId}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Idempotency-Key': `rfnd_part_${orderId}`,
      },
      body: JSON.stringify({ amount: partialAmount, reason: 'Partial goodwill adjustment' }),
    });
    assert.equal(partRefund.status, 200);
    assert.equal(partRefund.data.payment.status, 'PartiallyRefunded');
    assert.equal(partRefund.data.payment.refundedAmount, partialAmount);

    // Repeating same idempotency key does NOT refund twice
    const partReplay = await apiFetch(`/api/payments/${paymentDbId}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Idempotency-Key': `rfnd_part_${orderId}`,
      },
      body: JSON.stringify({ amount: partialAmount, reason: 'Partial goodwill adjustment' }),
    });
    assert.equal(partReplay.status, 200);
    assert.equal(partReplay.data.idempotent, true);
    assert.equal(partReplay.data.payment.refundedAmount, partialAmount);

    // Over-refund rejected
    const overRefund = await apiFetch(`/api/payments/${paymentDbId}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: booking.priceBreakdown.grandTotalWithDeposit, reason: 'Too much' }),
    });
    assert.equal(overRefund.status, 400);

    // Remaining full refund cancels booking and marks paymentStatus Refunded
    const remRefund = await apiFetch(`/api/payments/${paymentDbId}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Customer cancelled trip before pickup' }),
    });
    assert.equal(remRefund.status, 200);
    assert.equal(remRefund.data.payment.status, 'Refunded');
    assert.equal(remRefund.data.payment.refundedAmount, booking.priceBreakdown.grandTotalWithDeposit);
    assert.equal(remRefund.data.booking.paymentStatus, 'Refunded');
    assert.equal(remRefund.data.booking.status, 'Cancelled');
  });
});
