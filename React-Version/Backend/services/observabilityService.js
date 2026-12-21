const logger = require('./logger');

const LATENCY_WINDOW_SIZE = 200;
const ALERT_COOLDOWN_MS = 60_000;

const state = {
  totalRequests: 0,
  clientErrors: 0,
  serverErrors: 0,
  latenciesMs: [],
  lastAlertAtByKey: new Map(),
};

function recordRequestMetric(statusCode, durationMs) {
  state.totalRequests += 1;
  if (statusCode >= 500) {
    state.serverErrors += 1;
  } else if (statusCode >= 400) {
    state.clientErrors += 1;
  }
  if (Number.isFinite(durationMs) && durationMs >= 0) {
    state.latenciesMs.push(durationMs);
    if (state.latenciesMs.length > LATENCY_WINDOW_SIZE) {
      state.latenciesMs.shift();
    }
  }
}

function getHealthMetrics() {
  const count = state.latenciesMs.length;
  const sorted = [...state.latenciesMs].sort((a, b) => a - b);
  const avgLatencyMs =
    count > 0
      ? Math.round((sorted.reduce((sum, n) => sum + n, 0) / count) * 10) / 10
      : 0;
  const p95LatencyMs =
    count > 0
      ? Math.round(sorted[Math.min(count - 1, Math.floor(count * 0.95))] * 10) / 10
      : 0;

  return {
    uptimeSeconds: Math.round(process.uptime()),
    totalRequests: state.totalRequests,
    clientErrors: state.clientErrors,
    serverErrors: state.serverErrors,
    avgLatencyMs,
    p95LatencyMs,
  };
}

async function notifyOperationalAlert(eventKey, payload = {}) {
  const webhookUrl = String(process.env.ALERT_WEBHOOK_URL || '').trim();
  const now = Date.now();
  const lastAt = state.lastAlertAtByKey.get(eventKey) || 0;
  if (now - lastAt < ALERT_COOLDOWN_MS) {
    return { sent: false, reason: 'cooldown' };
  }
  state.lastAlertAtByKey.set(eventKey, now);

  if (!webhookUrl) {
    return { sent: false, reason: 'not_configured' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: 'autosphere-api',
        environment: process.env.NODE_ENV || 'development',
        event: eventKey,
        timestamp: new Date(now).toISOString(),
        ...payload,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { sent: true };
  } catch (err) {
    logger.warn('observability.alert_dispatch_failed', {
      eventKey,
      message: err.message,
    });
    return { sent: false, reason: 'dispatch_failed' };
  }
}

function resetObservabilityStateForTests() {
  state.totalRequests = 0;
  state.clientErrors = 0;
  state.serverErrors = 0;
  state.latenciesMs = [];
  state.lastAlertAtByKey.clear();
}

module.exports = {
  recordRequestMetric,
  getHealthMetrics,
  notifyOperationalAlert,
  resetObservabilityStateForTests,
};
