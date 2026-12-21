const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const { hashToken } = require('../utils/authTokens');
const { clearAllRateLimits } = require('../middleware/rateLimitMiddleware');

let server;
let baseUrl;
const createdEmails = [];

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
  return { status: res.status, headers: res.headers, data };
}

describe('Backend Auth Hardening & Token Lifecycle', () => {
  before(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    clearAllRateLimits();
    if (createdEmails.length > 0) {
      await User.deleteMany({ email: { $in: createdEmails } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('rejects expired JWT on /api/auth/me', async () => {
    const email = `node_expired_${crypto.randomBytes(4).toString('hex')}@autosphere.test`;
    createdEmails.push(email);

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Expired Token User',
        email,
        phone: '9876543210',
        password: 'StrongPassword@123',
      }),
    });
    assert.equal(reg.status, 201);

    const expiredToken = jwt.sign(
      { id: reg.data.user.id, role: 'customer', tv: 0, type: 'access' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );

    const me = await apiFetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(me.status, 401);
  });

  it('rejects inactive user on login, /api/auth/me, and refresh', async () => {
    const email = `node_inactive_${crypto.randomBytes(4).toString('hex')}@autosphere.test`;
    createdEmails.push(email);

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Inactive User',
        email,
        phone: '9876543210',
        password: 'StrongPassword@123',
      }),
    });
    assert.equal(reg.status, 201);
    const token = reg.data.token;
    const setCookie = reg.headers.get('set-cookie');
    const cookieHeader = setCookie ? setCookie.split(';')[0] : '';

    await User.updateOne({ email }, { $set: { isActive: false } });

    const me = await apiFetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(me.status, 401);

    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'StrongPassword@123' }),
    });
    assert.equal(login.status, 401);

    const refresh = await apiFetch('/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookieHeader },
    });
    assert.equal(refresh.status, 401);
  });

  it('verifies email with hashed single-use token and rejects expired or replayed tokens', async () => {
    const email = `node_verify_${crypto.randomBytes(4).toString('hex')}@autosphere.test`;
    createdEmails.push(email);

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Verify User',
        email,
        phone: '9876543210',
        password: 'StrongPassword@123',
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.emailVerified, false);

    // Replace with known raw token to verify hashing + single-use + expiry rules.
    const rawExpired = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { email },
      {
        $set: {
          emailVerificationTokenHash: hashToken(rawExpired),
          emailVerificationExpiresAt: new Date(Date.now() - 60_000),
        },
      }
    );

    const expiredRes = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: rawExpired }),
    });
    assert.equal(expiredRes.status, 400);

    const rawValid = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { email },
      {
        $set: {
          emailVerificationTokenHash: hashToken(rawValid),
          emailVerificationExpiresAt: new Date(Date.now() + 60_000),
        },
      }
    );

    const verifyOk = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: rawValid }),
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data.user.emailVerified, true);

    // Single-use check: replay must fail.
    const replay = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: rawValid }),
    });
    assert.equal(replay.status, 400);
  });

  it('resets password with hashed single-use token, revokes old JWTs, and rejects expired tokens', async () => {
    const email = `node_reset_${crypto.randomBytes(4).toString('hex')}@autosphere.test`;
    createdEmails.push(email);

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Reset User',
        email,
        phone: '9876543210',
        password: 'OldPassword@123',
      }),
    });
    assert.equal(reg.status, 201);
    const oldToken = reg.data.token;

    const forgot = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    assert.equal(forgot.status, 200);

    const dbUser = await User.findOne({ email }).select('+passwordResetTokenHash +passwordResetExpiresAt');
    assert.ok(dbUser.passwordResetTokenHash);
    assert.ok(dbUser.passwordResetExpiresAt > new Date());

    // Test expired token rejection
    const rawExpired = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { email },
      {
        $set: {
          passwordResetTokenHash: hashToken(rawExpired),
          passwordResetExpiresAt: new Date(Date.now() - 60_000),
        },
      }
    );
    const expiredRes = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: rawExpired, password: 'NewPassword@123' }),
    });
    assert.equal(expiredRes.status, 400);

    // Valid token resets password and increments tokenVersion
    const rawValid = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { email },
      {
        $set: {
          passwordResetTokenHash: hashToken(rawValid),
          passwordResetExpiresAt: new Date(Date.now() + 60_000),
        },
      }
    );

    const resetOk = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: rawValid, password: 'NewPassword@123' }),
    });
    assert.equal(resetOk.status, 200);

    // Single-use replay check
    const replay = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: rawValid, password: 'AnotherPassword@123' }),
    });
    assert.equal(replay.status, 400);

    // Old JWT invalidated by tokenVersion bump
    const meOld = await apiFetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    assert.equal(meOld.status, 401);

    // Old password rejected; new password accepted
    const oldLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'OldPassword@123' }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'NewPassword@123' }),
    });
    assert.equal(newLogin.status, 200);
  });
});
