const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const app = require('../server');
const { getMongoPoolOptions } = require('../config/db');
const {
  getHealthMetrics,
  notifyOperationalAlert,
  recordRequestMetric,
  resetObservabilityStateForTests,
} = require('../services/observabilityService');

let server;
let baseUrl;

describe('Phase 9 Deployment, Pooling & Observability', () => {
  before(async () => {
    resetObservabilityStateForTests();
    await mongoose.connect(process.env.MONGO_URI, getMongoPoolOptions());
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    resetObservabilityStateForTests();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('bounds MongoDB connection pooling options safely from env', () => {
    const prevMax = process.env.MONGO_MAX_POOL_SIZE;
    const prevMin = process.env.MONGO_MIN_POOL_SIZE;
    try {
      process.env.MONGO_MAX_POOL_SIZE = '999';
      process.env.MONGO_MIN_POOL_SIZE = '5';
      const opts = getMongoPoolOptions();
      assert.equal(opts.maxPoolSize, 100);
      assert.equal(opts.minPoolSize, 5);
      assert.ok(opts.serverSelectionTimeoutMS >= 1000);
    } finally {
      if (prevMax === undefined) delete process.env.MONGO_MAX_POOL_SIZE;
      else process.env.MONGO_MAX_POOL_SIZE = prevMax;
      if (prevMin === undefined) delete process.env.MONGO_MIN_POOL_SIZE;
      else process.env.MONGO_MIN_POOL_SIZE = prevMin;
    }
  });

  it('tracks rolling request metrics and throttles repeated alerts within cooldown', async () => {
    resetObservabilityStateForTests();
    recordRequestMetric(200, 12.4);
    recordRequestMetric(404, 5.2);
    recordRequestMetric(500, 48.0);

    const metrics = getHealthMetrics();
    assert.equal(metrics.totalRequests, 3);
    assert.equal(metrics.clientErrors, 1);
    assert.equal(metrics.serverErrors, 1);
    assert.ok(metrics.p95LatencyMs >= 12.4);

    const first = await notifyOperationalAlert('test.alert', { detail: 'once' });
    assert.equal(first.sent, false);
    assert.equal(first.reason, 'not_configured');

    const second = await notifyOperationalAlert('test.alert', { detail: 'twice' });
    assert.equal(second.sent, false);
    assert.equal(second.reason, 'cooldown');
  });

  it('exposes database readiness, uptime, and metrics on GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'connected');
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.equal(typeof body.metrics.totalRequests, 'number');
  });
});
