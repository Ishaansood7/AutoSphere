const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const Hub = require('../models/Hub');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let adminUser;
let customerToken;
let adminToken;
let createdHubId;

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

describe('Indian Vehicle Catalog & Hub GPS APIs', () => {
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
      name: 'Catalog Customer',
      email: `cat_cust_${tag}@autosphere.test`,
      phone: `91${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'customer',
      isVerified: true,
    });
    adminUser = await User.create({
      name: 'Catalog Admin',
      email: `cat_admin_${tag}@autosphere.test`,
      phone: `92${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'Password123!',
      role: 'admin',
      isVerified: true,
    });

    customerToken = signAccessToken(customerUser);
    adminToken = signAccessToken(adminUser);
    clearAllRateLimits();
  });

  after(async () => {
    if (createdHubId) {
      await Hub.deleteOne({ _id: createdHubId }).catch(() => {});
    }
    if (customerUser?._id) {
      await User.deleteOne({ _id: customerUser._id }).catch(() => {});
    }
    if (adminUser?._id) {
      await User.deleteOne({ _id: adminUser._id }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('lists Indian car brands and models for a selected brand', async () => {
    const brandsRes = await apiFetch('/api/vehicles/catalog/brands');
    assert.equal(brandsRes.status, 200);
    assert.equal(brandsRes.data.success, true);
    assert.ok(Array.isArray(brandsRes.data.brands));
    assert.ok(brandsRes.data.brands.includes('Tata'));
    assert.ok(brandsRes.data.brands.includes('Mahindra'));
    assert.ok(brandsRes.data.brands.includes('Maruti Suzuki'));

    const modelsRes = await apiFetch('/api/vehicles/catalog/models?brand=Tata');
    assert.equal(modelsRes.status, 200);
    assert.equal(modelsRes.data.success, true);
    assert.ok(Array.isArray(modelsRes.data.models));
    const nexon = modelsRes.data.models.find((m) => m.model === 'Nexon EV');
    assert.ok(nexon, 'Expected Nexon EV in Tata catalog');
    assert.equal(nexon.fuelType, 'Electric');
    assert.equal(typeof nexon.seats, 'number');

    const missingBrandRes = await apiFetch('/api/vehicles/catalog/models');
    assert.equal(missingBrandRes.status, 400);
  });

  it('returns active hubs and enforces admin RBAC on hub creation and updates', async () => {
    const publicList = await apiFetch('/api/hubs');
    assert.equal(publicList.status, 200);
    assert.equal(publicList.data.success, true);
    assert.ok(Array.isArray(publicList.data.hubs));

    const unauthCreate = await apiFetch('/api/hubs', {
      method: 'POST',
      body: JSON.stringify({ name: 'Unauth Hub', city: 'Delhi' }),
    });
    assert.equal(unauthCreate.status, 401);

    const custCreate = await apiFetch('/api/hubs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ name: 'Customer Hub', city: 'Delhi' }),
    });
    assert.equal(custCreate.status, 403);

    const uniqueHubName = `Mohali Test Hub ${crypto.randomBytes(3).toString('hex')}`;
    const adminCreate = await apiFetch('/api/hubs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: uniqueHubName,
        city: 'Mohali',
        state: 'Punjab',
        address: 'Sector 67, Sahibzada Ajit Singh Nagar, Punjab',
        lat: 30.6942,
        lng: 76.7263,
      }),
    });
    assert.equal(adminCreate.status, 201);
    assert.equal(adminCreate.data.success, true);
    assert.equal(adminCreate.data.hub.name, uniqueHubName);
    assert.equal(adminCreate.data.hub.lat, 30.6942);
    createdHubId = adminCreate.data.hub._id;

    const dupCreate = await apiFetch('/api/hubs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: uniqueHubName,
        city: 'Mohali',
        state: 'Punjab',
        address: 'Sector 67, Sahibzada Ajit Singh Nagar, Punjab',
        lat: 30.6942,
        lng: 76.7263,
      }),
    });
    assert.equal(dupCreate.status, 409);

    const deactivateRes = await apiFetch(`/api/hubs/${createdHubId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateRes.status, 200);
    assert.equal(deactivateRes.data.hub.isActive, false);

    const activeOnlyAfter = await apiFetch('/api/hubs');
    assert.equal(
      activeOnlyAfter.data.hubs.some((h) => String(h._id) === String(createdHubId)),
      false
    );

    const includeInactiveRes = await apiFetch('/api/hubs?includeInactive=true', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(
      includeInactiveRes.data.hubs.some((h) => String(h._id) === String(createdHubId)),
      true
    );
  });
});
