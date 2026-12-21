const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase7-unit-test-secret-minimum-32-chars';

const {
  encryptBuffer,
  decryptBuffer,
  maskDocumentNumber,
} = require('../services/kycService');
const {
  getPublicLegalConfig,
  renderRentalAgreementHtml,
} = require('../services/legalConfigService');

test('encryptBuffer and decryptBuffer round-trip AES-256-GCM payloads cleanly', () => {
  const sample = Buffer.from('AutoSphere-KYC-Binary-Test-Payload-2026', 'utf8');
  const encrypted = encryptBuffer(sample);

  assert.ok(encrypted.iv);
  assert.ok(encrypted.tag);
  assert.ok(encrypted.ciphertext);
  assert.notEqual(encrypted.ciphertext, sample.toString('base64'));

  const decrypted = decryptBuffer(encrypted);
  assert.equal(decrypted.toString('utf8'), sample.toString('utf8'));
});

test('decryptBuffer throws 404 KYC_PAYLOAD_UNAVAILABLE when encrypted payload is purged', () => {
  assert.throws(
    () => decryptBuffer({ iv: null, tag: null, ciphertext: null }),
    (err) => err && err.statusCode === 404 && err.code === 'KYC_PAYLOAD_UNAVAILABLE'
  );
});

test('maskDocumentNumber masks prefix and exposes at most last 4 characters', () => {
  assert.equal(maskDocumentNumber('PB10 20200012345'), '**********2345');
  assert.equal(maskDocumentNumber('ab12'), '****AB12');
  assert.equal(maskDocumentNumber(''), '****');
});

test('getPublicLegalConfig returns INR rules and operating entity structure', () => {
  const cfg = getPublicLegalConfig();
  assert.equal(cfg.rules.currency, 'INR');
  assert.ok(cfg.policyVersion);
  assert.ok(cfg.entity.legalName);
  assert.ok(cfg.entity.grievanceOfficer.email);
});

test('renderRentalAgreementHtml escapes HTML characters in customer/vehicle fields', () => {
  const html = renderRentalAgreementHtml(
    {
      _id: '65f1234567890abcdef12345',
      pickupDate: '2026-12-20T09:00:00.000Z',
      returnDate: '2026-12-22T09:00:00.000Z',
      pickupLocation: '<script>alert(1)</script> Ludhiana',
      protectionPlan: 'Standard',
      status: 'Confirmed',
      paymentStatus: 'Paid',
      totalPrice: 15000,
      securityDeposit: 5000,
      vehicle: { name: 'BMW <b>530i</b>', brand: 'BMW', model: '530i', category: 'Sedan' },
    },
    { name: 'Test <img src=x>', email: 'driver@example.com', phone: '9876543210' }
  );

  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('65f1234567890abcdef12345'));
});

