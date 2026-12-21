const test = require('node:test');
const assert = require('node:assert/strict');
const { z } = require('zod');

const { sanitizeRequestMiddleware, sanitizePlainText } = require('../middleware/sanitizeMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const { errorHandler, notFoundHandler } = require('../middleware/errorMiddleware');
const { sanitizeLogData, maskEmail, maskPhone } = require('../services/logger');

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    headersSent: false,
    set(key, val) {
      headers[String(key).toLowerCase()] = val;
      return this;
    },
    setHeader(key, val) {
      headers[String(key).toLowerCase()] = val;
      return this;
    },
    getHeader(key) {
      return headers[String(key).toLowerCase()];
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.headersSent = true;
      return this;
    },
  };
  return res;
}

test('sanitizeRequestMiddleware rejects NoSQL $ operators without reassigning read-only req.query', () => {
  // Simulate Express 5 read-only req.query getter
  const req = {
    id: 'req-nosql-1',
    originalUrl: '/api/vehicles',
    params: {},
    body: {},
  };
  Object.defineProperty(req, 'query', {
    get() {
      return { category: { $ne: 'SUV' } };
    },
    enumerable: true,
  });

  const res = createMockRes();
  let nextCalled = false;
  sanitizeRequestMiddleware(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'NOSQL_OPERATOR_REJECTED');

  // Express 5 simple query parser produces literal bracketed operator keys like 'category[$ne]'
  const simpleQueryReq = {
    id: 'req-nosql-1b',
    originalUrl: '/api/vehicles?category[$ne]=SUV',
    params: {},
    body: {},
    query: { 'category[$ne]': 'SUV' },
  };
  const simpleRes = createMockRes();
  let simpleNext = false;
  sanitizeRequestMiddleware(simpleQueryReq, simpleRes, () => {
    simpleNext = true;
  });
  assert.equal(simpleNext, false);
  assert.equal(simpleRes.statusCode, 400);
  assert.equal(simpleRes.body.code, 'NOSQL_OPERATOR_REJECTED');
});

test('sanitizeRequestMiddleware rejects prototype pollution and $ operator keys in req.body', () => {
  const payload = JSON.parse('{"email":{"$gt":""},"__proto__":{"polluted":true}}');
  const req = {
    id: 'req-nosql-2',
    originalUrl: '/api/auth/login',
    query: {},
    params: {},
    body: payload,
  };
  const res = createMockRes();
  let nextCalled = false;

  sanitizeRequestMiddleware(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'NOSQL_OPERATOR_REJECTED');
});

test('sanitizePlainText removes script tags and javascript: URIs without damaging safe copy', () => {
  const cleaned = sanitizePlainText('<script>alert(1)</script>Hello javascript:alert(2) World');
  assert.equal(cleaned.includes('<script>'), false);
  assert.equal(cleaned.toLowerCase().includes('javascript:'), false);
  assert.equal(cleaned.includes('Hello'), true);
});

test('validate middleware enforces strict schemas and emits unified error shape', () => {
  const mw = validate({
    body: z.object({ bookingId: z.string().min(5) }).strict(),
  });
  const req = {
    id: 'req-val-1',
    params: {},
    query: {},
    body: { bookingId: 'abc123', amount: 1 },
  };
  const res = createMockRes();
  let nextCalled = false;

  mw(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, 'RESTRICTED_OR_UNKNOWN_FIELD');
  assert.equal(res.body.requestId, 'req-val-1');
  assert.ok(Array.isArray(res.body.errors) && res.body.errors.length > 0);
});

test('createRateLimiter attaches RateLimit-* headers and returns 429 + Retry-After when exceeded', () => {
  const limiter = createRateLimiter({
    windowMs: 60000,
    max: 2,
    keyPrefix: `unit-rl-${Date.now()}`,
    message: 'Rate cap hit',
  });

  for (let i = 1; i <= 3; i += 1) {
    const req = { id: `req-rl-${i}`, ip: '198.51.100.10' };
    const res = createMockRes();
    let nextCalled = false;
    limiter(req, res, () => {
      nextCalled = true;
    });

    if (i <= 2) {
      assert.equal(nextCalled, true);
      assert.equal(res.getHeader('ratelimit-limit'), '2');
      assert.equal(res.getHeader('ratelimit-remaining'), String(2 - i));
    } else {
      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 429);
      assert.ok(Number(res.getHeader('retry-after')) >= 1);
      assert.equal(res.body.code, 'RATE_LIMITED');
    }
  }
});

test('logger redacts credentials and masks PII emails/phones', () => {
  assert.equal(maskEmail('alice@autosphere.in'), 'a***@autosphere.in');
  assert.equal(maskPhone('+91 9876543210'), '*********3210');

  const sanitized = sanitizeLogData({
    password: 'MySecretPassword',
    authorization: 'Bearer abc.def.ghi',
    email: 'customer@example.com',
    phone: '9876543210',
    nested: { razorpaySignature: 'deadbeef' },
  });

  assert.equal(sanitized.password, '[REDACTED]');
  assert.equal(sanitized.authorization, '[REDACTED]');
  assert.equal(sanitized.nested.razorpaySignature, '[REDACTED]');
  assert.equal(sanitized.email, 'c***@example.com');
  assert.equal(sanitized.phone, '******3210');
});

test('central errorHandler hides 500 internal details and stack traces in production', () => {
  const origEnv = process.env.NODE_ENV;
  const origSilent = process.env.LOG_SILENT;
  process.env.NODE_ENV = 'production';
  process.env.LOG_SILENT = 'true';

  try {
    const req = { id: 'req-err-1', originalUrl: '/api/boom' };
    const res = createMockRes();
    errorHandler(new Error('mongodb internal host secret leak'), req, res, () => {});
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Internal server error');
    assert.equal(res.body.code, 'INTERNAL_ERROR');
    assert.equal(res.body.requestId, 'req-err-1');
    assert.equal('stack' in res.body, false);

    const req404 = { id: 'req-404-1', method: 'GET', originalUrl: '/api/missing?secret=1' };
    const res404 = createMockRes();
    notFoundHandler(req404, res404);
    assert.equal(res404.statusCode, 404);
    assert.equal(res404.body.code, 'ROUTE_NOT_FOUND');
    assert.equal(res404.body.message.includes('secret=1'), false);
  } finally {
    process.env.NODE_ENV = origEnv;
    process.env.LOG_SILENT = origSilent;
  }
});
