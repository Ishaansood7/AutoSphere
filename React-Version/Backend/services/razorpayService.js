const crypto = require('node:crypto');
const Razorpay = require('razorpay');

let gatewayClientOverride = null;
let cachedSdkInstance = null;
let cachedSdkKeyPair = '';

function getRazorpayMode() {
  return String(process.env.RAZORPAY_MODE || 'test').trim().toLowerCase() === 'live'
    ? 'live'
    : 'test';
}

function getRazorpayCredentials() {
  const mode = getRazorpayMode();
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

  if (keyId && mode !== 'live' && !keyId.startsWith('rzp_test_')) {
    const err = new Error('AutoSphere is locked to Razorpay test mode (only rzp_test_* keys allowed).');
    err.statusCode = 503;
    err.code = 'TEST_MODE_ONLY';
    throw err;
  }

  return { mode, keyId, keySecret, webhookSecret };
}

function assertGatewayConfigured() {
  const creds = getRazorpayCredentials();
  if (!creds.keyId || !creds.keySecret) {
    const err = new Error('Razorpay test-mode credentials are not configured on the server.');
    err.statusCode = 503;
    err.code = 'GATEWAY_NOT_CONFIGURED';
    throw err;
  }
  return creds;
}

function assertWebhookConfigured() {
  const creds = getRazorpayCredentials();
  if (!creds.webhookSecret) {
    const err = new Error('Razorpay webhook secret is not configured on the server.');
    err.statusCode = 503;
    err.code = 'GATEWAY_NOT_CONFIGURED';
    throw err;
  }
  return creds;
}

function getRazorpayClient() {
  if (gatewayClientOverride) {
    return {
      client: gatewayClientOverride,
      creds: assertGatewayConfigured(),
    };
  }

  const creds = assertGatewayConfigured();
  const keyPair = `${creds.keyId}:${creds.keySecret}`;
  if (!cachedSdkInstance || cachedSdkKeyPair !== keyPair) {
    cachedSdkInstance = new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });
    cachedSdkKeyPair = keyPair;
  }

  return { client: cachedSdkInstance, creds };
}

function timingSafeHexEquals(expectedHex, receivedHex) {
  if (!expectedHex || !receivedHex || typeof receivedHex !== 'string') {
    return false;
  }
  const cleanReceived = receivedHex.trim().toLowerCase();
  if (cleanReceived.length !== expectedHex.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expectedHex, 'hex'),
      Buffer.from(cleanReceived, 'hex')
    );
  } catch {
    return false;
  }
}

function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  const { keySecret } = assertGatewayConfigured();
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexEquals(expected, signature);
}

function verifyWebhookSignature({ rawBodyBuffer, signature }) {
  const { webhookSecret } = assertWebhookConfigured();
  const payloadBuffer = Buffer.isBuffer(rawBodyBuffer)
    ? rawBodyBuffer
    : Buffer.from(String(rawBodyBuffer || ''), 'utf8');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(payloadBuffer)
    .digest('hex');
  return timingSafeHexEquals(expected, signature);
}

async function createRazorpayOrder({ amountPaise, currency = 'INR', receipt, notes = {} }) {
  const { client, creds } = getRazorpayClient();
  const order = await client.orders.create({
    amount: amountPaise,
    currency,
    receipt: String(receipt).slice(0, 40),
    notes,
  });
  return { order, keyId: creds.keyId, mode: creds.mode };
}

async function fetchRazorpayPayment(paymentId) {
  const { client } = getRazorpayClient();
  return client.payments.fetch(paymentId);
}

async function fetchRazorpayOrderPayments(orderId) {
  const { client } = getRazorpayClient();
  return client.orders.fetchPayments(orderId);
}

async function refundRazorpayPayment({ paymentId, amountPaise, notes = {} }) {
  const { client } = getRazorpayClient();
  return client.payments.refund(paymentId, {
    amount: amountPaise,
    notes,
  });
}

function setGatewayClientForTesting(mockClient) {
  gatewayClientOverride = mockClient || null;
}

module.exports = {
  getRazorpayMode,
  getRazorpayCredentials,
  assertGatewayConfigured,
  assertWebhookConfigured,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  fetchRazorpayPayment,
  fetchRazorpayOrderPayments,
  refundRazorpayPayment,
  setGatewayClientForTesting,
};
