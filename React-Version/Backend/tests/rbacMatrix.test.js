const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const { signAccessToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
let customerUser;
let customerToken;

async function rawRequest(route, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...headers,
    },
    body,
  });
  return res.status;
}

describe('Phase 8 Security Matrix & Fuzzing', () => {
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
      name: 'RBAC Matrix Customer',
      email: `rbac_matrix_${tag}@autosphere.test`,
      phone: '9876543299',
      password: 'Password@123',
      role: 'customer',
      isActive: true,
    });
    customerToken = signAccessToken(customerUser);
  });

  after(async () => {
    clearAllRateLimits();
    if (customerUser?._id) await User.deleteOne({ _id: customerUser._id });
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('enforces 401 unauthenticated and 403 customer role blocks across protected & admin routes', async () => {
    const dummyId = new mongoose.Types.ObjectId().toString();

    const authRequiredRoutes = [
      ['GET', '/api/auth/me'],
      ['GET', '/api/auth/me/export'],
      ['DELETE', '/api/auth/me'],
      ['GET', '/api/bookings/me'],
      ['POST', '/api/bookings'],
      ['GET', `/api/bookings/${dummyId}`],
      ['GET', `/api/bookings/${dummyId}/agreement`],
      ['GET', '/api/payments/me'],
      ['POST', '/api/payments/order'],
      ['GET', '/api/kyc/me'],
      ['POST', '/api/kyc/documents'],
    ];

    for (const [method, route] of authRequiredRoutes) {
      const status = await rawRequest(route, { method });
      assert.equal(status, 401, `Expected 401 for unauthenticated ${method} ${route}, got ${status}`);
    }

    const adminOnlyRoutes = [
      ['GET', '/api/admin/stats'],
      ['GET', '/api/admin/bookings'],
      ['GET', '/api/admin/users'],
      ['PATCH', `/api/admin/users/${dummyId}`],
      ['GET', '/api/admin/payments'],
      ['GET', '/api/admin/audit-logs'],
      ['GET', '/api/admin/kyc'],
      ['GET', `/api/admin/kyc/${dummyId}/document`],
      ['PATCH', `/api/admin/kyc/${dummyId}`],
      ['GET', '/api/contact'],
      ['PATCH', `/api/contact/${dummyId}`],
      ['POST', '/api/vehicles'],
      ['DELETE', `/api/vehicles/${dummyId}`],
    ];

    for (const [method, route] of adminOnlyRoutes) {
      const unauthStatus = await rawRequest(route, { method });
      assert.equal(
        unauthStatus,
        401,
        `Expected 401 for unauthenticated admin route ${method} ${route}, got ${unauthStatus}`
      );

      const custStatus = await rawRequest(route, {
        method,
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.equal(
        custStatus,
        403,
        `Expected 403 for customer on admin route ${method} ${route}, got ${custStatus}`
      );
    }
  });

  it('rejects malformed JSON and NoSQL operator injection fuzzing payloads with 400', async () => {
    const malformedStatus = await rawRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken@example.com", "password": ',
    });
    assert.equal(malformedStatus, 400);

    const operatorStatus = await rawRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $ne: '' }, password: { $gt: '' } }),
    });
    assert.equal(operatorStatus, 400);

    const queryOperatorStatus = await rawRequest('/api/vehicles?pricePerDay[$gt]=0');
    assert.equal(queryOperatorStatus, 400);
  });
});
