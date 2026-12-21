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
const VehicleTelemetry = require('../models/VehicleTelemetry');
const { processOverdueSettlements } = require('../services/holdExpiryService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let customerToken;
let adminToken;
const createdBookingIds = [];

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

describe('Mileage Rules, Security Deposit Settlement, 7-Day Auto-Deduction & Customer Telemetry', () => {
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
    customerUser = await User.create({
      name: 'Settlement Customer',
      email: `settle_cust_${tag}@autosphere.test`,
      phone: `96${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Settlement Admin',
      email: `settle_admin_${tag}@autosphere.test`,
      phone: `97${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `Mileage Test Car ${tag}`,
      brand: 'Maruti Suzuki',
      model: 'Brezza',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10MS${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Petrol',
      seats: 5,
      pricePerDay: 2000,
      deposit: 5000,
      mileageLimitPerDay: 250,
      extraKmChargeInr: 15,
      mileageRules: [{ minDays: 4, maxDays: null, kmPerDay: 300 }],
      image: '/Assets/Img/front-page.webp',
      available: true,
    });

    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    if (createdBookingIds.length > 0) {
      await Payment.deleteMany({ booking: { $in: createdBookingIds } }).catch(() => {});
      await Booking.deleteMany({ _id: { $in: createdBookingIds } }).catch(() => {});
    }
    if (testVehicle?._id) {
      await VehicleTelemetry.deleteMany({ vehicle: testVehicle._id }).catch(() => {});
      await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    }
    if (customerUser?._id) await User.deleteOne({ _id: customerUser._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('applies duration mileage rules, computes extra-km & FASTag settlement, pays due once, and auto-deducts after 7 days', async () => {
    // 4-day booking triggers mileageRules (300 km/day -> 1200 km total, ₹15/extra km)
    const d1 = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString();
    const d2 = new Date(Date.now() + 44 * 24 * 60 * 60 * 1000).toISOString();

    const quoteRes = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: d1,
        returnDate: d2,
      }),
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.quote.kmPerDay, 300);
    assert.equal(quoteRes.data.quote.allowedTotalKm, quoteRes.data.quote.days * 300);
    assert.equal(quoteRes.data.quote.extraKmChargeInr, 15);
    assert.equal(
      quoteRes.data.quote.grandTotalWithDeposit,
      quoteRes.data.quote.rentalTotal + 5000
    );

    const bookRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: d1,
        returnDate: d2,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Chandigarh Lounge',
        termsAccepted: true,
      }),
    });
    assert.equal(bookRes.status, 201);
    const bookingId = bookRes.data.booking._id;
    createdBookingIds.push(bookingId);

    // Simulate paid & Active trip + telemetry ping
    await Booking.updateOne(
      { _id: bookingId },
      { $set: { status: 'Active', paymentStatus: 'Paid', depositStatus: 'Held', holdExpiresAt: null } }
    );
    await VehicleTelemetry.create({
      vehicle: testVehicle._id,
      lat: 30.8924,
      lng: 75.8266,
      odometerKm: 10500,
      fuelOrBatteryPercent: 78,
      speedKmh: 45,
    });

    const teleRes = await apiFetch(`/api/bookings/${bookingId}/telemetry`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(teleRes.status, 200);
    assert.equal(teleRes.data.liveTelemetryAvailable, true);
    assert.equal(teleRes.data.telemetry.odometerKm, 10500);
    assert.equal(teleRes.data.pickupHub.name, 'Ludhiana Hub');

    // Admin records return odometer: 10000 -> (10000 + allowed + 100) (100 extra km * ₹15 = ₹1500) + ₹300 FASTag = ₹1800
    const endOdo = 10000 + quoteRes.data.quote.allowedTotalKm + 100;
    const settleRes = await apiFetch(`/api/admin/bookings/${bookingId}/settlement`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        odometerStartKm: 10000,
        odometerEndKm: endOdo,
        tollOrFineFee: 300,
        inspectionPassed: true,
        inspectionChecklist: {
          exteriorClean: true,
          interiorClean: true,
          tiresAndLightsOk: true,
          documentsAndKeysReturned: true,
          fastagIntact: true,
        },
      }),
    });
    assert.equal(settleRes.status, 200);
    assert.equal(settleRes.data.settlement.extraKm, 100);
    assert.equal(settleRes.data.settlement.extraKmFee, 1500);
    assert.equal(settleRes.data.settlement.totalPendingCharges, 1800);
    assert.equal(settleRes.data.settlement.settlementPaymentStatus, 'Pending');

    // Admin cannot deduct deposit before 7-day window without forceDeduct
    const earlyRefund = await apiFetch(`/api/admin/bookings/${bookingId}/refund-deposit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(earlyRefund.status, 400);

    // Force dueDeadlineAt past 7 days -> processOverdueSettlements auto-deducts ₹1800 and refunds ₹3200
    await Booking.updateOne(
      { _id: bookingId },
      { $set: { 'settlement.dueDeadlineAt': new Date(Date.now() - 60 * 1000) } }
    );
    const swept = await processOverdueSettlements();
    assert.ok(swept >= 1);

    const updated = await Booking.findById(bookingId);
    assert.equal(updated.settlement.settlementPaymentStatus, 'DeductedFromDeposit');
    assert.equal(updated.settlement.depositDeducted, 1800);
    assert.equal(updated.settlement.depositRefunded, 3200);
    assert.equal(updated.depositStatus, 'PartiallyDeducted');
  });
});
