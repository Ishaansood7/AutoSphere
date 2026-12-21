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
const DamageReport = require('../models/DamageReport');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let ownerUser;
let otherUser;
let adminUser;
let testVehicle;
let testBooking;
let ownerToken;
let otherToken;
let adminToken;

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

describe('Vehicle QC Baseline, Damage Report Photo Enforcement & Baseline Rollover', () => {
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
      name: 'Damage Renter',
      email: `dmg_owner_${tag}@autosphere.test`,
      phone: `91${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    otherUser = await User.create({
      name: 'Other Renter',
      email: `dmg_other_${tag}@autosphere.test`,
      phone: `92${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Damage Admin',
      email: `dmg_admin_${tag}@autosphere.test`,
      phone: `93${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    testVehicle = await Vehicle.create({
      name: `QC Test SUV ${tag}`,
      brand: 'Tata',
      model: 'Harrier',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10QC${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Diesel',
      seats: 5,
      pricePerDay: 3000,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: '/Assets/Img/front-page.webp',
      qcBaselinePhotos: [
        { label: 'Front', url: '/Assets/Img/front-baseline.webp' },
        { label: 'Rear', url: '/Assets/Img/rear-baseline.webp' },
      ],
      available: true,
    });

    const pickupDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const returnDate = new Date(Date.now());
    testBooking = await Booking.create({
      user: ownerUser._id,
      vehicle: testVehicle._id,
      pickupDate,
      returnDate,
      pickupLocation: 'Ludhiana Hub',
      dropoffLocation: 'Ludhiana Hub',
      totalDays: 2,
      totalPrice: 6199,
      status: 'Completed',
      paymentStatus: 'Paid',
      depositStatus: 'Held',
    });

    ownerToken = signAccessToken(ownerUser);
    otherToken = signAccessToken(otherUser);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    if (testBooking?._id) {
      await DamageReport.deleteMany({ booking: testBooking._id }).catch(() => {});
      await Booking.deleteOne({ _id: testBooking._id }).catch(() => {});
    }
    if (testVehicle?._id) await Vehicle.deleteOne({ _id: testVehicle._id }).catch(() => {});
    if (ownerUser?._id) await User.deleteOne({ _id: ownerUser._id }).catch(() => {});
    if (otherUser?._id) await User.deleteOne({ _id: otherUser._id }).catch(() => {});
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('blocks unverified damage charges, validates failed QC photos, rolls forward baseline for next customer, and enforces RBAC', async () => {
    // 1. Admin cannot charge damageFee without uploaded damage photos
    const unverifiedCharge = await apiFetch(`/api/admin/bookings/${testBooking._id}/settlement`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        damageFee: 1500,
        inspectionPassed: true,
      }),
    });
    assert.equal(unverifiedCharge.status, 400);
    assert.equal(unverifiedCharge.data.code, 'DAMAGE_PHOTO_REQUIRED');

    // 2. Marking QC Failed without uploading afterUrl is rejected
    const missingPhoto = await apiFetch(`/api/admin/bookings/${testBooking._id}/damage-report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        qcItems: [
          {
            label: 'Rear',
            beforeUrl: '/Assets/Img/rear-baseline.webp',
            qcStatus: 'Failed',
            afterUrl: '',
            reason: 'Bumper scratch',
            repairCostInr: 1500,
          },
        ],
      }),
    });
    assert.equal(missingPhoto.status, 400);
    assert.equal(missingPhoto.data.code, 'DAMAGE_PHOTO_REQUIRED');

    // 3. Valid QC report with Front=Passed, Rear=Failed (+photo), and Other=Alloy Rim (+photo)
    const submitRes = await apiFetch(`/api/admin/bookings/${testBooking._id}/damage-report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        qcItems: [
          {
            label: 'Front',
            beforeUrl: '/Assets/Img/front-baseline.webp',
            qcStatus: 'Passed',
            afterUrl: '',
            reason: '',
            repairCostInr: 0,
          },
          {
            label: 'Rear',
            beforeUrl: '/Assets/Img/rear-baseline.webp',
            qcStatus: 'Failed',
            afterUrl: '/Assets/Img/rear-damage-2026.webp',
            reason: 'Rear bumper dent on right corner',
            repairCostInr: 1500,
          },
        ],
        otherDamages: [
          {
            label: 'Alloy Rim',
            photoUrl: '/Assets/Img/alloy-rim-scratch.webp',
            reason: 'Curb rash on front-left alloy',
            repairCostInr: 800,
          },
        ],
      }),
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.data.totalDamageCostInr, 2300);

    // 4. Vehicle baseline automatically rolled forward for the next customer
    const updatedVehicle = await Vehicle.findById(testVehicle._id).lean();
    const rearBaseline = updatedVehicle.qcBaselinePhotos.find((p) => p.label === 'Rear');
    const rimBaseline = updatedVehicle.qcBaselinePhotos.find((p) => p.label === 'Alloy Rim');
    assert.equal(rearBaseline.url, '/Assets/Img/rear-damage-2026.webp');
    assert.equal(rimBaseline.url, '/Assets/Img/alloy-rim-scratch.webp');

    // 5. Settlement now accepts damageFee synced from DamageReport
    const settleRes = await apiFetch(`/api/admin/bookings/${testBooking._id}/settlement`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        damageFee: 2300,
        inspectionPassed: true,
      }),
    });
    assert.equal(settleRes.status, 200);
    assert.equal(settleRes.data.settlement.damageFee, 2300);
    assert.equal(settleRes.data.settlement.damageItems.length, 2);

    // 6. Owner can view damage report; other customer is forbidden (403)
    const ownerView = await apiFetch(`/api/bookings/${testBooking._id}/damage-report`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(ownerView.status, 200);
    assert.equal(ownerView.data.damageItems.length, 2);

    const otherView = await apiFetch(`/api/bookings/${testBooking._id}/damage-report`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    assert.equal(otherView.status, 403);
  });
});
