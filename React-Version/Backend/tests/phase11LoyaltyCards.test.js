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
const LoyaltyCard = require('../models/LoyaltyCard');
const LoyaltyRedemption = require('../models/LoyaltyRedemption');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let ownerUser;
let otherUser;
let adminUser;
let testVehicle;
let ownerToken;
let otherToken;
let adminToken;
const createdCardIds = [];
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

describe('Loyalty Card Issuing, Reward Rules, and Security Lifecycle', () => {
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
    ownerUser = await User.create({
      name: 'Loyalty Owner',
      email: `loy_owner_${tag}@autosphere.test`,
      phone: `93${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    otherUser = await User.create({
      name: 'Other Customer',
      email: `loy_other_${tag}@autosphere.test`,
      phone: `94${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Loyalty Admin',
      email: `loy_admin_${tag}@autosphere.test`,
      phone: `95${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `Loyalty Test SUV ${tag}`,
      brand: 'Tata',
      model: 'Harrier',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10LC${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Diesel',
      seats: 5,
      pricePerDay: 3000,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: '/Assets/Img/front-page.webp',
      available: true,
    });

    ownerToken = signAccessToken(ownerUser);
    otherToken = signAccessToken(otherUser);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    if (createdBookingIds.length > 0) {
      await LoyaltyRedemption.deleteMany({ booking: { $in: createdBookingIds } }).catch(() => {});
      await Booking.deleteMany({ _id: { $in: createdBookingIds } }).catch(() => {});
    }
    if (createdCardIds.length > 0) {
      await LoyaltyCard.deleteMany({ _id: { $in: createdCardIds } }).catch(() => {});
    }
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    if (ownerUser?._id) await User.deleteOne({ _id: ownerUser._id }).catch(() => {});
    if (otherUser?._id) await User.deleteOne({ _id: otherUser._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('enforces admin-only issuing, personal ownership, minDays, single-use replay protection, and cancel release', async () => {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const custAttempt = await apiFetch('/api/growth/admin/loyalty/cards', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        title: 'Unauthorized Card',
        rewardType: 'flat',
        value: 500,
        expiresAt,
      }),
    });
    assert.equal(custAttempt.status, 403);

    const personalCode = `PERS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const issueRes = await apiFetch('/api/growth/admin/loyalty/cards', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        code: personalCode,
        title: 'VIP ₹500 SUV Reward',
        rewardType: 'flat',
        value: 500,
        assignedUserEmail: ownerUser.email,
        minTier: 'Bronze',
        minDays: 2,
        allowedCategories: ['SUV'],
        maxUsesTotal: 1,
        maxUsesPerUser: 1,
        expiresAt,
      }),
    });
    assert.equal(issueRes.status, 201);
    assert.equal(issueRes.data.card.code, personalCode);
    createdCardIds.push(issueRes.data.card._id);

    // Owner sees card in their wallet; otherUser does NOT
    const ownerWallet = await apiFetch('/api/growth/loyalty/me', {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(ownerWallet.status, 200);
    assert.ok(ownerWallet.data.cards.some((c) => c.code === personalCode));

    const otherWallet = await apiFetch('/api/growth/loyalty/me', {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    assert.equal(otherWallet.status, 200);
    assert.equal(
      otherWallet.data.cards.some((c) => c.code === personalCode),
      false
    );

    // Other user cannot validate or steal personal card
    const stolenCheck = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherToken}` },
      body: JSON.stringify({ code: personalCode, subtotalInr: 6000 }),
    });
    assert.equal(stolenCheck.status, 403);

    // Owner cannot apply card on 1-day trip (minDays: 2)
    const d1 = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
    const d2OneDay = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString();
    const shortQuote = await apiFetch('/api/bookings/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: d1,
        returnDate: d2OneDay,
        campaignCode: personalCode,
      }),
    });
    assert.equal(shortQuote.status, 400);

    // Owner books 2 days -> discount applied and usage reserved
    const d2TwoDays = new Date(Date.now() + 22 * 24 * 60 * 60 * 1000).toISOString();
    const bookRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: d1,
        returnDate: d2TwoDays,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        campaignCode: personalCode,
        termsAccepted: true,
      }),
    });
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.data.booking.priceBreakdown.discountSource, 'loyalty_card');
    assert.equal(bookRes.data.booking.priceBreakdown.discountAmount, 500);
    createdBookingIds.push(bookRes.data.booking._id);

    // Replay attempt on another date must fail
    const d3 = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();
    const d4 = new Date(Date.now() + 27 * 24 * 60 * 60 * 1000).toISOString();
    const replayRes = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate: d3,
        returnDate: d4,
        pickupLocation: 'Ludhiana Hub',
        dropoffLocation: 'Ludhiana Hub',
        campaignCode: personalCode,
        termsAccepted: true,
      }),
    });
    assert.equal(replayRes.status, 400);

    // Cancel first booking -> usage released -> card becomes usable again
    const cancelRes = await apiFetch(`/api/bookings/${bookRes.data.booking._id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ reason: 'Testing loyalty release' }),
    });
    assert.equal(cancelRes.status, 200);

    const cardAfterCancel = await LoyaltyCard.findById(issueRes.data.card._id);
    assert.equal(cardAfterCancel.usedCount, 0);
  });

  it('enforces tier gating, free_addon rule, and admin pause/revoke', async () => {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const goldCode = `GOLD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const goldRes = await apiFetch('/api/growth/admin/loyalty/cards', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        code: goldCode,
        title: 'Gold 15% Benefit',
        rewardType: 'percent',
        value: 15,
        minTier: 'Gold',
        maxDiscountInr: 3000,
        maxUsesTotal: 50,
        expiresAt,
      }),
    });
    assert.equal(goldRes.status, 201);
    createdCardIds.push(goldRes.data.card._id);

    // Bronze ownerUser cannot redeem Gold-only card
    const bronzeCheck = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ code: goldCode, subtotalInr: 10000 }),
    });
    assert.equal(bronzeCheck.status, 400);

    // Free GPS add-on card
    const gpsCode = `GPS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const gpsRes = await apiFetch('/api/growth/admin/loyalty/cards', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        code: gpsCode,
        title: 'Complimentary GPS',
        rewardType: 'free_addon',
        freeAddonId: 'gps',
        minTier: 'Bronze',
        maxUsesTotal: 10,
        expiresAt,
      }),
    });
    assert.equal(gpsRes.status, 201);
    createdCardIds.push(gpsRes.data.card._id);

    // Fails if GPS not selected
    const noAddonCheck = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ code: gpsCode, subtotalInr: 6000, totalDays: 2, addOns: [] }),
    });
    assert.equal(noAddonCheck.status, 400);

    // Succeeds when GPS selected (2 days * ₹250 = ₹500)
    const withAddonCheck = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ code: gpsCode, subtotalInr: 6500, totalDays: 2, addOns: ['gps'] }),
    });
    assert.equal(withAddonCheck.status, 200);
    assert.equal(withAddonCheck.data.discountInr, 500);

    // Admin revokes card -> subsequent validation fails
    const revokeRes = await apiFetch(`/api/growth/admin/loyalty/cards/${gpsRes.data.card._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Revoked' }),
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ code: gpsCode, subtotalInr: 6500, totalDays: 2, addOns: ['gps'] }),
    });
    assert.equal(afterRevoke.status, 400);

    // Admin overview returns stats & cards
    const overviewRes = await apiFetch('/api/growth/admin/loyalty/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.data.stats.totalCards >= 2);
  });
});
