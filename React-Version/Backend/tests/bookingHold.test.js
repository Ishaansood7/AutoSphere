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
const { expireStalePendingBookings } = require('../services/holdExpiryService');

let server;
let baseUrl;
let testUser;
let testVehicle;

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

describe('Phase 2 Hold Expiry & Availability Release', () => {
  before(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const tag = crypto.randomBytes(4).toString('hex');
    testUser = await User.create({
      name: 'Hold Expiry Tester',
      email: `hold_${tag}@autosphere.test`,
      phone: '9876543210',
      password: 'StrongPassword@123',
      role: 'customer',
      isActive: true,
    });

    testVehicle = await Vehicle.create({
      name: `Hold Expiry Vehicle ${tag}`,
      brand: 'Tata',
      model: 'Nexon',
      category: 'SUV',
      year: 2026,
      location: 'Ludhiana Hub',
      registrationNumber: `PB10HD${tag.slice(0, 4).toUpperCase()}`,
      status: 'Available',
      transmission: 'Automatic',
      fuelType: 'Electric',
      seats: 5,
      pricePerDay: 3500,
      deposit: 5000,
      mileageLimitPerDay: 250,
      image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80',
      available: true,
    });
  });

  after(async () => {
    if (testVehicle) {
      await Booking.deleteMany({ vehicle: testVehicle._id });
      await Vehicle.deleteOne({ _id: testVehicle._id });
    }
    if (testUser) {
      await User.deleteOne({ _id: testUser._id });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('expires stale unpaid Pending holds and frees dates for new bookings', async () => {
    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: testUser.email, password: 'StrongPassword@123' }),
    });
    assert.equal(login.status, 200);
    const token = login.data.token;

    const pickupDate = new Date(Date.now() + 85 * 24 * 3600 * 1000).toISOString();
    const returnDate = new Date(Date.now() + 87 * 24 * 3600 * 1000).toISOString();

    const first = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate,
        returnDate,
        pickupLocation: 'Ludhiana Hub',
      }),
    });
    assert.equal(first.status, 201);
    const firstId = first.data.booking._id;

    // Force hold expiration in DB
    await Booking.updateOne(
      { _id: firstId },
      { $set: { holdExpiresAt: new Date(Date.now() - 60_000) } }
    );

    const expiredCount = await expireStalePendingBookings();
    assert.ok(expiredCount >= 1);

    const refreshedFirst = await Booking.findById(firstId);
    assert.equal(refreshedFirst.status, 'Cancelled');
    assert.equal(refreshedFirst.cancellation.actorRole, 'system');

    // Dates are now free for a fresh booking
    const second = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        vehicleId: testVehicle._id.toString(),
        pickupDate,
        returnDate,
        pickupLocation: 'Ludhiana Hub',
      }),
    });
    assert.equal(second.status, 201);
  });
});
