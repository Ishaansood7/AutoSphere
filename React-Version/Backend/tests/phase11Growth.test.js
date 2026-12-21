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
const Payment = require('../models/Payment');
const Review = require('../models/Review');
const CorporateAccount = require('../models/CorporateAccount');
const Campaign = require('../models/Campaign');
const BranchTransfer = require('../models/BranchTransfer');
const VehicleTelemetry = require('../models/VehicleTelemetry');
const NewsletterSubscriber = require('../models/NewsletterSubscriber');
const { computeLoyaltyProfile } = require('../services/loyaltyService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let testVehicle;
let completedBooking;
let customerToken;
let adminToken;
let createdCampaignCode;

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

describe('Phase 11 Post-Launch Growth Features', () => {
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
      name: 'Growth Driver',
      email: `p11_cust_${tag}@autosphere.test`,
      phone: '9876543255',
      password: 'Password@123',
      role: 'customer',
      isActive: true,
    });
    adminUser = await User.create({
      name: 'Growth Admin',
      email: `p11_admin_${tag}@autosphere.test`,
      phone: '9876543256',
      password: 'Password@123',
      role: 'admin',
      isActive: true,
    });
    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);

    testVehicle = await Vehicle.create({
      name: `Growth Sedan ${tag}`,
      brand: 'AutoSphere',
      model: 'Tourer',
      year: 2026,
      category: 'Sedan',
      transmission: 'Automatic',
      fuelType: 'Hybrid',
      seats: 5,
      pricePerDay: 3800,
      deposit: 5000,
      image: '/Assets/Img/placeholder-car.jpg',
      location: 'Ludhiana Hub',
      locations: ['Ludhiana Hub'],
      available: true,
      status: 'Available',
    });

    completedBooking = await Booking.create({
      user: customerUser._id,
      vehicle: testVehicle._id,
      pickupDate: new Date(Date.now() - 5 * 86400 * 1000),
      returnDate: new Date(Date.now() - 3 * 86400 * 1000),
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      totalDays: 2,
      totalPrice: 7799,
      status: 'Completed',
      paymentStatus: 'Paid',
    });
  });

  after(async () => {
    clearAllRateLimits();
    if (testVehicle?._id) {
      await Review.deleteMany({ vehicle: testVehicle._id });
      await BranchTransfer.deleteMany({ vehicle: testVehicle._id });
      await VehicleTelemetry.deleteMany({ vehicle: testVehicle._id });
      await Vehicle.deleteOne({ _id: testVehicle._id });
    }
    if (completedBooking?._id) await Booking.deleteOne({ _id: completedBooking._id });
    if (customerUser?._id) {
      await CorporateAccount.deleteMany({ ownerUser: customerUser._id });
      await User.deleteOne({ _id: customerUser._id });
    }
    if (createdCampaignCode) await Campaign.deleteOne({ code: createdCampaignCode });
    await NewsletterSubscriber.deleteMany({ email: /@autosphere\.test$/ });
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id });
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('computes loyalty tiers strictly from real spend rather than hardcoded labels', () => {
    assert.equal(computeLoyaltyProfile({ lifetimeSpendInr: 0, completedTrips: 0 }).tier, 'Bronze');
    assert.equal(computeLoyaltyProfile({ lifetimeSpendInr: 25000, completedTrips: 2 }).tier, 'Silver');
    assert.equal(computeLoyaltyProfile({ lifetimeSpendInr: 75000, completedTrips: 5 }).tier, 'Gold');
    const plat = computeLoyaltyProfile({ lifetimeSpendInr: 160000, completedTrips: 10 });
    assert.equal(plat.tier, 'Platinum');
    assert.equal(plat.discountPercent, 8);
    assert.equal(plat.nextTier, null);
  });

  it('handles review submission + admin moderation, corporate accounts, campaigns, transfers, and telemetry', async () => {
    // 1. Customer submits review -> starts Pending -> not public until Approved
    const revRes = await apiFetch('/api/growth/reviews', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        bookingId: String(completedBooking._id),
        rating: 5,
        title: 'Smooth hybrid drive',
        comment: 'Clean cabin and fast pickup at Ludhiana Hub.',
      }),
    });
    assert.equal(revRes.status, 201);
    const reviewId = revRes.data.review._id;

    const publicBefore = await apiFetch(`/api/growth/reviews?vehicleId=${testVehicle._id}`);
    assert.equal(publicBefore.data.count, 0);

    const modRes = await apiFetch(`/api/growth/admin/reviews/${reviewId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Approved', moderationNote: 'Verified trip' }),
    });
    assert.equal(modRes.status, 200);

    const publicAfter = await apiFetch(`/api/growth/reviews?vehicleId=${testVehicle._id}`);
    assert.equal(publicAfter.data.count, 1);
    assert.equal(publicAfter.data.avgRating, 5);

    // 2. Loyalty endpoint
    const loyaltyRes = await apiFetch('/api/growth/loyalty/me', {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(loyaltyRes.status, 200);
    assert.equal(loyaltyRes.data.loyalty.completedTrips, 1);

    // 3. Corporate account request & approval
    const corpReq = await apiFetch('/api/growth/corporate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        companyName: 'Punjab Mobility Corp',
        gstin: '03AABCU9603R1ZM',
        billingAddress: 'Model Town, Ludhiana 141002',
        billingEmail: 'billing@punjabmobility.test',
      }),
    });
    assert.equal(corpReq.status, 201);
    const corpId = corpReq.data.corporateAccount._id;

    const corpApprove = await apiFetch(`/api/growth/admin/corporate/${corpId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Approved', creditLimitInr: 250000 }),
    });
    assert.equal(corpApprove.status, 200);
    assert.equal(corpApprove.data.corporateAccount.status, 'Approved');

    // 4. Campaign create & server-side validation
    createdCampaignCode = `AUTO${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const campRes = await apiFetch('/api/growth/admin/campaigns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        code: createdCampaignCode,
        kind: 'referral',
        discountType: 'percent',
        value: 10,
        minSpendInr: 3000,
        maxDiscountInr: 1000,
        expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        maxUses: 50,
      }),
    });
    assert.equal(campRes.status, 201);

    const campValOk = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ code: createdCampaignCode, subtotalInr: 6000 }),
    });
    assert.equal(campValOk.status, 200);
    assert.equal(campValOk.data.discountInr, 600);

    const campValTooLow = await apiFetch('/api/growth/campaigns/validate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ code: createdCampaignCode, subtotalInr: 1000 }),
    });
    assert.equal(campValTooLow.status, 400);

    // 5. Multi-branch transfer updates vehicle location on completion
    const trCreate = await apiFetch('/api/growth/admin/transfers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        vehicleId: String(testVehicle._id),
        fromBranch: 'Ludhiana Hub',
        toBranch: 'Chandigarh Lounge',
        scheduledAt: new Date(Date.now() + 86400 * 1000).toISOString(),
      }),
    });
    assert.equal(trCreate.status, 201);
    const transferId = trCreate.data.transfer._id;

    const trComplete = await apiFetch(`/api/growth/admin/transfers/${transferId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(trComplete.status, 200);
    const movedVehicle = await Vehicle.findById(testVehicle._id);
    assert.equal(movedVehicle.location, 'Chandigarh Lounge');

    // 6. Telemetry ingest & fetch
    const telIngest = await apiFetch('/api/growth/admin/telemetry', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        vehicleId: String(testVehicle._id),
        lat: 30.901,
        lng: 75.8573,
        odometerKm: 12450,
        fuelOrBatteryPercent: 82,
        speedKmh: 0,
      }),
    });
    assert.equal(telIngest.status, 201);

    const telList = await apiFetch(`/api/growth/admin/telemetry/${testVehicle._id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(telList.status, 200);
    assert.equal(telList.data.count, 1);

    // Newsletter subscription persists in MongoDB
    const subRes = await apiFetch('/api/growth/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email: `news_${Date.now()}@autosphere.test` }),
    });
    assert.equal(subRes.status, 201);
    assert.equal(subRes.data.success, true);

    // 7. Real-spend Gold loyalty discount auto-applies in quote & booking, and anti-stacks with campaign
    const seedPayment = await Payment.create({
      booking: completedBooking._id,
      user: customerUser._id,
      provider: 'razorpay',
      mode: 'test',
      orderId: `order_loyalty_${Date.now()}`,
      amount: 80000,
      amountPaise: 8000000,
      currency: 'INR',
      status: 'Captured',
    });

    try {
      const start = new Date(Date.now() + 210 * 86400 * 1000).toISOString();
      const end = new Date(Date.now() + 212 * 86400 * 1000).toISOString();

      const quoteLoyalty = await apiFetch('/api/bookings/quote', {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: JSON.stringify({
          vehicleId: String(testVehicle._id),
          pickupDate: start,
          returnDate: end,
          protectionPlan: 'basic',
        }),
      });
      assert.equal(quoteLoyalty.status, 200);
      assert.equal(quoteLoyalty.data.quote.discountSource, 'loyalty');
      assert.equal(quoteLoyalty.data.quote.loyaltyTier, 'Gold');
      assert.ok(quoteLoyalty.data.quote.discountAmount > 0);

      // With campaign (10% > 5% Gold): campaign wins without stacking both
      const bookWithCamp = await apiFetch('/api/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: JSON.stringify({
          vehicleId: String(testVehicle._id),
          pickupDate: start,
          returnDate: end,
          pickupLocation: 'Chandigarh Lounge',
          dropoffLocation: 'Chandigarh Lounge',
          protectionPlan: 'basic',
          addons: [],
          agreementAccepted: true,
          campaignCode: createdCampaignCode,
        }),
      });
      assert.equal(bookWithCamp.status, 201);
      const createdBk = bookWithCamp.data.booking;
      assert.equal(createdBk.priceBreakdown.discountSource, 'campaign');
      assert.equal(createdBk.priceBreakdown.campaignCode, createdCampaignCode);
      assert.equal(createdBk.totalPrice, createdBk.priceBreakdown.rentalTotal);

      await Booking.deleteOne({ _id: createdBk._id });
    } finally {
      await Payment.deleteOne({ _id: seedPayment._id });
    }
  });
});
