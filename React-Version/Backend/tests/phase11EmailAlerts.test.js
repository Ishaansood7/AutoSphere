const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const {
  sendBookingConfirmationEmail,
  sendBookingCancellationEmail,
  sendReturnReminderEmail,
  sendSettlementSummaryEmail,
  sendDepositRefundEmail,
} = require('../services/emailService');
const { sendUpcomingReturnReminders } = require('../services/holdExpiryService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let user;
let vehicle;
let activeBooking;
let cancelBookingDoc;
let token;

describe('Transactional Email Alerts & Return Reminder Job (No SMS)', () => {
  before(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const tag = crypto.randomBytes(4).toString('hex');
    user = await User.create({
      name: 'Email Alert Driver',
      email: `email_alert_${tag}@autosphere.test`,
      phone: `91${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });

    vehicle = await Vehicle.create({
      name: `Alert Test Car ${tag}`,
      brand: 'Tata',
      model: 'Nexon',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10EM${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Petrol',
      seats: 5,
      pricePerDay: 2200,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: '/Assets/Img/front-page.webp',
      available: true,
    });

    const now = Date.now();
    activeBooking = await Booking.create({
      user: user._id,
      vehicle: vehicle._id,
      pickupDate: new Date(now - 24 * 60 * 60 * 1000),
      returnDate: new Date(now + 6 * 60 * 60 * 1000), // due in 6 hours
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      totalDays: 1,
      totalPrice: 2399,
      status: 'Active',
      paymentStatus: 'Paid',
    });

    cancelBookingDoc = await Booking.create({
      user: user._id,
      vehicle: vehicle._id,
      pickupDate: new Date(now + 15 * 24 * 60 * 60 * 1000),
      returnDate: new Date(now + 17 * 24 * 60 * 60 * 1000),
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      totalDays: 2,
      totalPrice: 4599,
      status: 'Pending',
      paymentStatus: 'Unpaid',
    });

    token = signAccessToken(user);
    clearAllRateLimits();
  });

  after(async () => {
    if (activeBooking?._id) await Booking.deleteOne({ _id: activeBooking._id }).catch(() => {});
    if (cancelBookingDoc?._id) await Booking.deleteOne({ _id: cancelBookingDoc._id }).catch(() => {});
    if (vehicle?._id) await Vehicle.deleteOne({ _id: vehicle._id }).catch(() => {});
    if (user?._id) await User.deleteOne({ _id: user._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('dispatches booking, return reminder (idempotently), settlement, deposit refund, and cancellation emails', async () => {
    const conf = await sendBookingConfirmationEmail({
      to: user.email,
      name: user.name,
      bookingId: activeBooking._id,
      vehicleName: vehicle.name,
      pickupDate: activeBooking.pickupDate,
      returnDate: activeBooking.returnDate,
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      rentalTotal: 2399,
      securityDeposit: 5000,
      allowedTotalKm: 250,
      extraKmChargeInr: 12,
    });
    assert.equal(typeof conf.messageId, 'string');

    const settle = await sendSettlementSummaryEmail({
      to: user.email,
      name: user.name,
      bookingId: activeBooking._id,
      vehicleName: vehicle.name,
      totalPendingCharges: 600,
      extraKm: 25,
      extraKmFee: 300,
      tollOrFineFee: 300,
      fuelFee: 0,
      lateFee: 0,
      damageFee: 0,
      dueDeadlineAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      depositHeld: 5000,
    });
    assert.equal(typeof settle.messageId, 'string');

    const refund = await sendDepositRefundEmail({
      to: user.email,
      name: user.name,
      bookingId: activeBooking._id,
      vehicleName: vehicle.name,
      depositRefunded: 5000,
      depositDeducted: 0,
      razorpayRefundId: 'rfnd_test_123',
    });
    assert.equal(typeof refund.messageId, 'string');

    const directRem = await sendReturnReminderEmail({
      to: user.email,
      name: user.name,
      bookingId: activeBooking._id,
      vehicleName: vehicle.name,
      returnDate: activeBooking.returnDate,
      dropoffLocation: 'Ludhiana Hub',
      allowedTotalKm: 250,
      extraKmChargeInr: 12,
    });
    assert.equal(typeof directRem.messageId, 'string');

    const directCancel = await sendBookingCancellationEmail({
      to: user.email,
      name: user.name,
      bookingId: cancelBookingDoc._id,
      vehicleName: vehicle.name,
      reason: 'Plan changed',
      refundAmount: 0,
    });
    assert.equal(typeof directCancel.messageId, 'string');

    // Scheduled return reminder sends once and marks alerts.returnReminderSentAt
    const firstSweep = await sendUpcomingReturnReminders();
    assert.ok(firstSweep >= 1);
    const afterFirst = await Booking.findById(activeBooking._id);
    assert.ok(afterFirst.alerts.returnReminderSentAt);

    // Second sweep for same booking does not re-send
    const secondSweep = await sendUpcomingReturnReminders();
    assert.equal(secondSweep, 0);

    // Cancelling booking via API records alerts.cancellationSentAt
    const cancelRes = await fetch(`${baseUrl}/api/bookings/${cancelBookingDoc._id}/cancel`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason: 'User cancelled' }),
    });
    assert.equal(cancelRes.status, 200);
    const cancelledDoc = await Booking.findById(cancelBookingDoc._id);
    assert.ok(cancelledDoc.alerts.cancellationSentAt);
  });
});
