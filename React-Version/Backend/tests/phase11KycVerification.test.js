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
const KycDocument = require('../models/KycDocument');
const {
  validateIndianDocumentFormat,
  submitKycDocument,
  checkDriverLicenseEligibility,
} = require('../services/kycService');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

let server;
let baseUrl;
let userA;
let userB;
let adminUser;
let testVehicle;
let testBooking;
let tokenA;
let adminToken;
const createdDocIds = [];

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

describe('Automated Indian Document Verification & DL Pickup Enforcement', () => {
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
    userA = await User.create({
      name: 'KYC Driver A',
      email: `kyc_a_${tag}@autosphere.test`,
      phone: `98${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    userB = await User.create({
      name: 'KYC Driver B',
      email: `kyc_b_${tag}@autosphere.test`,
      phone: `99${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'KYC Admin',
      email: `kyc_admin_${tag}@autosphere.test`,
      phone: `90${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `KYC Test Car ${tag}`,
      brand: 'Hyundai',
      model: 'Creta',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10KY${tag.slice(0, 4).toUpperCase()}`,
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

    const pickupDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const returnDate = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000);
    testBooking = await Booking.create({
      user: userA._id,
      vehicle: testVehicle._id,
      pickupDate,
      returnDate,
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      totalDays: 2,
      totalPrice: 5199,
      status: 'Confirmed',
      paymentStatus: 'Paid',
    });

    tokenA = signAccessToken(userA);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    delete process.env.REQUIRE_VERIFIED_DL_AT_PICKUP;
    if (createdDocIds.length > 0) {
      await KycDocument.deleteMany({ _id: { $in: createdDocIds } }).catch(() => {});
    }
    if (testBooking?._id) await Booking.deleteOne({ _id: testBooking._id }).catch(() => {});
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    if (userA?._id) await User.deleteOne({ _id: userA._id }).catch(() => {});
    if (userB?._id) await User.deleteOne({ _id: userB._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('validates Indian DL and Govt ID formats and blocks duplicate document hashes across accounts', async () => {
    assert.equal(validateIndianDocumentFormat('driving_license', 'PB10 20220094321').valid, true);
    assert.equal(validateIndianDocumentFormat('govt_id', 'ABCDE1234F').valid, true);
    assert.equal(validateIndianDocumentFormat('govt_id', 'A1234567').valid, true);

    assert.throws(
      () => validateIndianDocumentFormat('driving_license', 'INVALID123'),
      (err) => err.statusCode === 400 && err.code === 'INVALID_DOCUMENT_FORMAT'
    );
    assert.throws(
      () => validateIndianDocumentFormat('govt_id', 'BADID'),
      (err) => err.statusCode === 400 && err.code === 'INVALID_DOCUMENT_FORMAT'
    );

    const uniqueDl = `PB10 2022${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    const doc = await submitKycDocument({
      userId: userA._id,
      documentType: 'driving_license',
      documentNumber: uniqueDl,
      issuingAuthority: 'RTO Ludhiana',
      expiryDate: '2032-12-31',
      buffer: TINY_PNG,
      originalName: 'dl.png',
    });
    createdDocIds.push(doc._id);
    assert.equal(doc.verificationChecks.formatValid, true);
    assert.equal(doc.verificationChecks.duplicateFree, true);

    // Same DL submitted by userB must be rejected as duplicate (409)
    await assert.rejects(
      () =>
        submitKycDocument({
          userId: userB._id,
          documentType: 'driving_license',
          documentNumber: uniqueDl,
          issuingAuthority: 'RTO Ludhiana',
          expiryDate: '2032-12-31',
          buffer: TINY_PNG,
          originalName: 'dl.png',
        }),
      (err) => err.statusCode === 409 && err.code === 'DUPLICATE_KYC_DOCUMENT'
    );

    // Before admin verifies DL: dlStatus is ineligible and REQUIRE_VERIFIED_DL_AT_PICKUP blocks Active
    const meBefore = await apiFetch('/api/kyc/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(meBefore.status, 200);
    assert.equal(meBefore.data.dlStatus.eligible, false);

    process.env.REQUIRE_VERIFIED_DL_AT_PICKUP = 'true';
    const blockedHandover = await apiFetch(`/api/bookings/${testBooking._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Active' }),
    });
    assert.equal(blockedHandover.status, 400);
    assert.equal(blockedHandover.data.code, 'KYC_DL_REQUIRED');

    // Admin verifies DL -> handover succeeds
    await KycDocument.updateOne({ _id: doc._id }, { $set: { status: 'Verified', reviewedAt: new Date() } });
    const dlCheck = await checkDriverLicenseEligibility(userA._id, testBooking.returnDate);
    assert.equal(dlCheck.eligible, true);

    const allowedHandover = await apiFetch(`/api/bookings/${testBooking._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Active' }),
    });
    assert.equal(allowedHandover.status, 200);
    assert.equal(allowedHandover.data.booking.status, 'Active');
  });
});
