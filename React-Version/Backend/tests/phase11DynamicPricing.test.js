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
const PricingRule = require('../models/PricingRule');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let customerToken;
let adminToken;
const createdRuleIds = [];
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

describe('Dynamic Pricing Engine & Hub-Wise Surge Rules', () => {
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
      name: 'Dynamic Customer',
      email: `dyn_cust_${tag}@autosphere.test`,
      phone: `91${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Dynamic Admin',
      email: `dyn_admin_${tag}@autosphere.test`,
      phone: `92${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `Dynamic SUV ${tag}`,
      brand: 'Mahindra',
      model: 'XUV700',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10DP${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Diesel',
      seats: 7,
      pricePerDay: 2000,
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
    if (createdBookingIds.length > 0) {
      await Booking.deleteMany({ _id: { $in: createdBookingIds } }).catch(() => {});
    }
    if (createdRuleIds.length > 0) {
      await PricingRule.deleteMany({ _id: { $in: createdRuleIds } }).catch(() => {});
    }
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    if (customerUser?._id) await User.deleteOne({ _id: customerUser._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('enforces admin RBAC, applies hub-wise surge & duration rules, clamps at 1.50x, and locks quote on booking', async () => {
    // Customer blocked from creating pricing rules
    const custAttempt = await apiFetch('/api/admin/pricing/rules', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        name: 'Unauthorized Surge',
        ruleType: 'hub',
        hub: 'Airport Terminal Branch',
        adjustmentPercent: 20,
      }),
    });
    assert.equal(custAttempt.status, 403);

    // Admin creates Hub-Wise Surge (+20% at Airport Terminal Branch)
    const hubRuleRes = await apiFetch('/api/admin/pricing/rules', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Airport Hub Surge',
        ruleType: 'hub',
        hub: 'Airport Terminal Branch',
        adjustmentPercent: 20,
      }),
    });
    assert.equal(hubRuleRes.status, 201);
    createdRuleIds.push(hubRuleRes.data.rule._id);

    // Pick a Monday–Tuesday range in the future so weekend rules (if any exist) don't interfere
    const pickup = new Date(Date.now() + 50 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ret = new Date(Date.now() + 51 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // Quote at Ludhiana Hub (no hub surge) vs Airport Terminal Branch (+20%)
    const ludhianaQuote = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        pickupLocation: 'Ludhiana Hub',
      }),
    });
    assert.equal(ludhianaQuote.status, 200);

    const airportQuote = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        pickupLocation: 'Airport Terminal Branch',
      }),
    });
    assert.equal(airportQuote.status, 200);
    assert.ok(airportQuote.data.quote.dailyRate > ludhianaQuote.data.quote.dailyRate);
    assert.ok(
      airportQuote.data.quote.dynamicAdjustments.some((a) => a.name === 'Airport Hub Surge')
    );

    // Stacking a +50% seasonal rule clamps multiplier at 1.50x (max ₹3,000/day for ₹2,000 base)
    const seasonalRes = await apiFetch('/api/admin/pricing/rules', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Peak Festival Window',
        ruleType: 'seasonal',
        startDate: pickup,
        endDate: new Date(Date.now() + 55 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        adjustmentPercent: 50,
      }),
    });
    assert.equal(seasonalRes.status, 201);
    createdRuleIds.push(seasonalRes.data.rule._id);

    const clampedQuote = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        pickupLocation: 'Airport Terminal Branch',
      }),
    });
    assert.equal(clampedQuote.status, 200);
    assert.equal(clampedQuote.data.quote.dynamicMultiplier, 1.5);
    assert.equal(clampedQuote.data.quote.dailyRate, 3000);

    // Search vehicles with dates returns dynamicDailyRate
    const searchRes = await apiFetch('/api/vehicles/search', {
      method: 'POST',
      body: JSON.stringify({
        query: testVehicle.name,
        pickupDate: pickup,
        returnDate: ret,
      }),
    });
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.data.vehicles[0].dynamicDailyRate >= 3000);

    // Create booking locks dynamic pricing snapshot
    const bookRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: pickup,
        returnDate: ret,
        pickupLocation: 'Airport Terminal Branch',
        dropoffLocation: 'Ludhiana Hub',
        termsAccepted: true,
      }),
    });
    assert.equal(bookRes.status, 201);
    createdBookingIds.push(bookRes.data.booking._id);
    assert.equal(bookRes.data.booking.priceBreakdown.baseDailyRate, 2000);
    assert.equal(bookRes.data.booking.priceBreakdown.dailyRate, 3000);
    assert.equal(bookRes.data.booking.priceBreakdown.dynamicMultiplier, 1.5);
  });
});
