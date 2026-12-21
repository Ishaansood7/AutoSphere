const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_autosphere123';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_secret_autosphere_test';

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const { setGatewayClientForTesting } = require('../services/razorpayService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let customerToken;
let adminToken;
let orderSeq = 1;
const stubPayments = new Map();
const createdBookingIds = [];

function signRzp(orderId, paymentId) {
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
  const data = await res.json();
  return { status: res.status, data };
}

describe('Deposit-First Booking (Split Payment) Lifecycle', () => {
  before(async () => {
    setGatewayClientForTesting({
      orders: {
        async create({ amount, currency, receipt, notes }) {
          const id = `order_df_${Date.now()}_${orderSeq++}`;
          return { id, amount, currency, receipt, notes, status: 'created' };
        },
        async fetchPayments() {
          return { items: [] };
        },
      },
      payments: {
        async fetch(paymentId) {
          return stubPayments.get(paymentId) || { id: paymentId, status: 'captured' };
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
      name: 'Deposit First Driver',
      email: `df_cust_${tag}@autosphere.test`,
      phone: `91${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Deposit First Admin',
      email: `df_admin_${tag}@autosphere.test`,
      phone: `92${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `Split Pay SUV ${tag}`,
      brand: 'Hyundai',
      model: 'Creta',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10DF${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Petrol',
      seats: 5,
      pricePerDay: 2500,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: '/Assets/Img/front-page.webp',
      available: true,
    });

    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    setGatewayClientForTesting(null);
    if (createdBookingIds.length > 0) {
      await Payment.deleteMany({ booking: { $in: createdBookingIds } }).catch(() => {});
      await Booking.deleteMany({ _id: { $in: createdBookingIds } }).catch(() => {});
    }
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    if (customerUser?._id) await User.deleteOne({ _id: customerUser._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('collects deposit upfront, blocks pickup until balance is paid, and allows online or hub balance collection', async () => {
    const pickup = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ret = new Date(Date.now() + 62 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // 1. Quote with deposit_first
    const quoteRes = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        paymentPlan: 'deposit_first',
      }),
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.quote.paymentPlan, 'deposit_first');
    assert.equal(quoteRes.data.quote.upfrontPayableInr, 5000);
    assert.equal(
      quoteRes.data.quote.remainingRentalBalanceInr,
      quoteRes.data.quote.rentalTotal
    );

    // 2. Create deposit_first booking
    const bookRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        paymentPlan: 'deposit_first',
        termsAccepted: true,
      }),
    });
    assert.equal(bookRes.status, 201);
    const booking = bookRes.data.booking;
    createdBookingIds.push(booking._id);
    assert.equal(booking.paymentPlan, 'deposit_first');
    assert.equal(booking.balancePaymentStatus, 'DueAtPickup');

    // 3. Pay upfront deposit only (₹5,000)
    const depOrderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId: booking._id }),
    });
    assert.equal(depOrderRes.status, 201);
    assert.equal(depOrderRes.data.order.amount, 5000);

    const depPayId = `pay_df_dep_${Date.now()}`;
    stubPayments.set(depPayId, {
      id: depPayId,
      order_id: depOrderRes.data.order.id,
      amount: 5000 * 100,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });

    const depVerify = await apiFetch('/api/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId: booking._id,
        razorpay_order_id: depOrderRes.data.order.id,
        razorpay_payment_id: depPayId,
        razorpay_signature: signRzp(depOrderRes.data.order.id, depPayId),
      }),
    });
    assert.equal(depVerify.status, 200);
    assert.equal(depVerify.data.booking.status, 'Confirmed');
    assert.equal(depVerify.data.booking.paymentStatus, 'PartiallyPaid');
    assert.equal(depVerify.data.booking.depositStatus, 'Held');

    // 4. Handover to Active blocked while pickup balance is due
    const blockedHandover = await apiFetch(`/api/bookings/${booking._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Active' }),
    });
    assert.equal(blockedHandover.status, 400);
    assert.equal(blockedHandover.data.code, 'PICKUP_BALANCE_DUE');

    // 5. Pay remaining rental balance online via purpose='pickup_balance'
    const balOrderRes = await apiFetch('/api/payments/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ bookingId: booking._id, purpose: 'pickup_balance' }),
    });
    assert.equal(balOrderRes.status, 201);
    assert.equal(balOrderRes.data.order.amount, booking.priceBreakdown.remainingRentalBalanceInr);

    const balPayId = `pay_df_bal_${Date.now()}`;
    stubPayments.set(balPayId, {
      id: balPayId,
      order_id: balOrderRes.data.order.id,
      amount: balOrderRes.data.order.amountPaise,
      currency: 'INR',
      status: 'captured',
      method: 'card',
    });

    const balVerify = await apiFetch('/api/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId: booking._id,
        razorpay_order_id: balOrderRes.data.order.id,
        razorpay_payment_id: balPayId,
        razorpay_signature: signRzp(balOrderRes.data.order.id, balPayId),
      }),
    });
    assert.equal(balVerify.status, 200);
    assert.equal(balVerify.data.booking.paymentStatus, 'Paid');
    assert.equal(balVerify.data.booking.balancePaymentStatus, 'PaidOnline');

    // 6. Now handover to Active succeeds!
    const allowedHandover = await apiFetch(`/api/bookings/${booking._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Active' }),
    });
    assert.equal(allowedHandover.status, 200);
    assert.equal(allowedHandover.data.booking.status, 'Active');

    // 7. Second deposit_first booking tests hub collection & cancellation refund of paid deposit only
    const pickup2 = new Date(Date.now() + 70 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ret2 = new Date(Date.now() + 72 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const book2Res = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup2,
        returnDate: ret2,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        paymentPlan: 'deposit_first',
        termsAccepted: true,
      }),
    });
    assert.equal(book2Res.status, 201);
    const b2Id = book2Res.data.booking._id;
    createdBookingIds.push(b2Id);

    await Booking.updateOne(
      { _id: b2Id },
      { $set: { status: 'Confirmed', paymentStatus: 'PartiallyPaid', depositStatus: 'Held', holdExpiresAt: null } }
    );

    const cancel2 = await apiFetch(`/api/bookings/${b2Id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ reason: 'Changed plans' }),
    });
    assert.equal(cancel2.status, 200);
    assert.equal(cancel2.data.booking.cancellation.refundAmount, 5000);
  });
});
