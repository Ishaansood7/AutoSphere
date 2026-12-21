const test = require('node:test');
const assert = require('node:assert/strict');
const { URLSearchParams } = require('node:url');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit_test_jwt_secret_value_for_autosphere_suite_32chars';

const {
  MAX_IMAGE_BYTES,
  detectImageFormat,
  stripImageMetadata,
  validateAndProcessImage,
  createSignedUploadUrl,
  verifySignedUploadParams,
} = require('../services/storageService');
const { redactAuditValue } = require('../services/auditService');

function buildPngWithTextChunk(keyword, text) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4); // synthetic CRC ok for structural sanitizer test
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(1, 0);
  ihdrData.writeUInt32BE(1, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6;

  const textData = Buffer.concat([Buffer.from(keyword, 'ascii'), Buffer.from([0]), Buffer.from(text, 'utf8')]);
  const idatData = Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01]);
  const iendData = Buffer.alloc(0);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdrData),
    makeChunk('tEXt', textData),
    makeChunk('IDAT', idatData),
    makeChunk('IEND', iendData),
  ]);
}

function buildJpegWithExif(secretNote) {
  const soi = Buffer.from([0xff, 0xd8]);
  const app1Payload = Buffer.from(`Exif\0\0${secretNote}`, 'utf8');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(app1Payload.length + 2, 0);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, app1Payload]);

  const sof0Payload = Buffer.from([8, 0, 1, 0, 1, 3, 1, 0x11, 0]);
  const sof0Len = Buffer.alloc(2);
  sof0Len.writeUInt16BE(sof0Payload.length + 2, 0);
  const sof0 = Buffer.concat([Buffer.from([0xff, 0xc0]), sof0Len, sof0Payload]);

  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]);
  return Buffer.concat([soi, app1, sof0, sos]);
}

test('rejects SVG disguised with .jpg filename using magic-byte validation', () => {
  const svgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.throws(
    () => validateAndProcessImage({ buffer: svgBuffer, originalName: 'car-photo.jpg' }),
    (err) => err.code === 'INVALID_IMAGE_TYPE' && err.statusCode === 400
  );
});

test('rejects images exceeding 5 MB size limit', () => {
  const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0);
  oversized[0] = 0xff;
  oversized[1] = 0xd8;
  oversized[2] = 0xff;
  assert.throws(
    () => validateAndProcessImage({ buffer: oversized, originalName: 'huge.jpg' }),
    (err) => err.code === 'FILE_TOO_LARGE' && err.statusCode === 400
  );
});

test('strips tEXt metadata chunks from PNG buffers while keeping valid PNG chunks', () => {
  const secret = 'GPS-28.7041N-77.1025E-CAMERA';
  const rawPng = buildPngWithTextChunk('Comment', secret);
  assert.equal(rawPng.includes(Buffer.from(secret)), true);

  const detected = detectImageFormat(rawPng);
  assert.equal(detected.mimeType, 'image/png');

  const stripped = stripImageMetadata(rawPng, 'image/png');
  assert.equal(stripped.includes(Buffer.from('tEXt')), false);
  assert.equal(stripped.includes(Buffer.from(secret)), false);
  assert.equal(stripped.includes(Buffer.from('IHDR')), true);
  assert.equal(stripped.includes(Buffer.from('IDAT')), true);
  assert.equal(stripped.includes(Buffer.from('IEND')), true);
});

test('strips APP1 EXIF segment from JPEG buffers while preserving image frame', () => {
  const secret = 'PRIVATE_DEVICE_SERIAL_XYZ';
  const rawJpg = buildJpegWithExif(secret);
  assert.equal(rawJpg.includes(Buffer.from(secret)), true);

  const result = validateAndProcessImage({ buffer: rawJpg, originalName: '../../path/car.jpeg' });
  assert.equal(result.mimeType, 'image/jpeg');
  assert.equal(result.ext, 'jpg');
  assert.equal(result.buffer.includes(Buffer.from(secret)), false);
  assert.equal(result.buffer[0], 0xff);
  assert.equal(result.buffer[1], 0xd8);
});

test('signed upload URL verification accepts valid tokens and rejects tampering or expiry', () => {
  const key = '11111111-2222-4333-8444-555555555555.png';
  const url = createSignedUploadUrl(key, { ttlSeconds: 300 });
  const queryPart = url.split('?')[1];
  const params = new URLSearchParams(queryPart);
  const exp = params.get('exp');
  const sig = params.get('sig');

  assert.equal(verifySignedUploadParams(key, exp, sig).valid, true);
  const tamperedSig = `${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`;
  assert.equal(verifySignedUploadParams(key, exp, tamperedSig).valid, false);
  assert.equal(verifySignedUploadParams('different-key.png', exp, sig).valid, false);
  assert.equal(verifySignedUploadParams(key, String(Math.floor(Date.now() / 1000) - 10), sig).valid, false);
});

test('audit redaction removes sensitive credential and signature properties recursively', () => {
  const redacted = redactAuditValue({
    name: 'Admin User',
    password: 'hashed_password_secret',
    resetPasswordTokenHash: 'abc123',
    nested: {
      signature: 'hmac-sig',
      rawEventIds: ['evt_1'],
      status: 'Confirmed',
    },
  });

  assert.equal(redacted.name, 'Admin User');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.resetPasswordTokenHash, '[REDACTED]');
  assert.equal(redacted.nested.signature, '[REDACTED]');
  assert.equal(redacted.nested.rawEventIds, '[REDACTED]');
  assert.equal(redacted.nested.status, 'Confirmed');
});
