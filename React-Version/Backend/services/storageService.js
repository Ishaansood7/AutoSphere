const crypto = require('node:crypto');
const path = require('node:path');
const MediaAsset = require('../models/MediaAsset');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_SCOPES = ['fleet', 'private'];

function createStorageError(message, statusCode = 400, code = 'INVALID_IMAGE') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function getSigningSecret() {
  if (process.env.STORAGE_SIGNING_SECRET) {
    return process.env.STORAGE_SIGNING_SECRET;
  }
  const baseSecret = process.env.JWT_SECRET;
  if (!baseSecret) {
    throw createStorageError('Media signing secret is not configured', 500, 'STORAGE_CONFIG_ERROR');
  }
  return crypto
    .createHmac('sha256', baseSecret)
    .update('autosphere-media-signing-key')
    .digest('hex');
}

/**
 * Inspect magic bytes rather than trusting filenames or Content-Type headers.
 */
function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    throw createStorageError('Invalid or empty image payload', 400, 'INVALID_IMAGE_TYPE');
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSig.every((byte, idx) => buffer[idx] === byte)) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  throw createStorageError(
    'Unsupported file format. Only valid JPEG, PNG, and WebP images are permitted.',
    400,
    'INVALID_IMAGE_TYPE'
  );
}

/**
 * Remove EXIF, XMP, IPTC, Photoshop, and comment segments from JPEG streams while keeping image frames.
 */
function stripJpegMetadata(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw createStorageError('Corrupted JPEG header', 400, 'INVALID_IMAGE_DATA');
  }

  const out = [buffer.subarray(0, 2)];
  let pos = 2;
  let foundImageFrame = false;

  while (pos < buffer.length) {
    if (buffer[pos] !== 0xff) {
      throw createStorageError('Malformed JPEG marker structure', 400, 'INVALID_IMAGE_DATA');
    }

    while (pos < buffer.length && buffer[pos] === 0xff) {
      pos += 1;
    }

    if (pos >= buffer.length) {
      break;
    }

    const marker = buffer[pos];
    pos += 1;

    // End of image
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      return Buffer.concat(out);
    }

    // Start of scan: copy SOS header and compressed entropy stream to the end
    if (marker === 0xda) {
      foundImageFrame = true;
      out.push(Buffer.from([0xff, marker]));
      out.push(buffer.subarray(pos));
      return Buffer.concat(out);
    }

    // Standalone markers without length
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      out.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (pos + 2 > buffer.length) {
      throw createStorageError('Truncated JPEG segment length', 400, 'INVALID_IMAGE_DATA');
    }

    const segmentLength = buffer.readUInt16BE(pos);
    if (segmentLength < 2 || pos + segmentLength > buffer.length) {
      throw createStorageError('Invalid JPEG segment length', 400, 'INVALID_IMAGE_DATA');
    }

    if (marker >= 0xc0 && marker <= 0xc3) {
      foundImageFrame = true;
    }

    // Strip EXIF/XMP (APP1 0xE1), Photoshop/IPTC (APP13 0xED), other APPn except APP0 (JFIF 0xE0), and COM (0xFE)
    const isMetadataSegment =
      marker === 0xfe ||
      (marker >= 0xe1 && marker <= 0xef);

    if (!isMetadataSegment) {
      out.push(Buffer.from([0xff, marker]));
      out.push(buffer.subarray(pos, pos + segmentLength));
    }

    pos += segmentLength;
  }

  if (!foundImageFrame) {
    throw createStorageError('Invalid JPEG image stream', 400, 'INVALID_IMAGE_DATA');
  }

  return Buffer.concat(out);
}

/**
 * Remove eXIf, tEXt, zTXt, iTXt, and tIME metadata chunks from PNG buffers.
 */
function stripPngMetadata(buffer) {
  const chunks = [buffer.subarray(0, 8)];
  let pos = 8;
  let sawIhdr = false;
  let sawIend = false;
  const strippedChunkTypes = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

  while (pos + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    const totalChunkSize = 12 + length;

    if (pos + totalChunkSize > buffer.length) {
      throw createStorageError('Truncated PNG chunk', 400, 'INVALID_IMAGE_DATA');
    }

    if (type === 'IHDR') sawIhdr = true;
    if (type === 'IEND') sawIend = true;

    if (!strippedChunkTypes.has(type)) {
      chunks.push(buffer.subarray(pos, pos + totalChunkSize));
    }

    pos += totalChunkSize;
    if (type === 'IEND') {
      break;
    }
  }

  if (!sawIhdr || !sawIend) {
    throw createStorageError('Incomplete PNG image stream', 400, 'INVALID_IMAGE_DATA');
  }

  return Buffer.concat(chunks);
}

/**
 * Remove EXIF and XMP metadata chunks from WebP RIFF containers.
 */
function stripWebpMetadata(buffer) {
  if (buffer.length < 16) {
    throw createStorageError('Corrupted WebP header', 400, 'INVALID_IMAGE_DATA');
  }

  const keptChunks = [];
  let pos = 12;
  let hasBitstream = false;

  while (pos + 8 <= buffer.length) {
    const fourCC = buffer.subarray(pos, pos + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(pos + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const endPos = pos + 8 + paddedSize;

    if (endPos > buffer.length) {
      throw createStorageError('Truncated WebP chunk', 400, 'INVALID_IMAGE_DATA');
    }

    if (fourCC === 'VP8 ' || fourCC === 'VP8L' || fourCC === 'VP8X' || fourCC === 'ANMF') {
      hasBitstream = true;
    }

    if (fourCC !== 'EXIF' && fourCC !== 'XMP ') {
      const chunkBuf = Buffer.from(buffer.subarray(pos, endPos));
      // Clear EXIF (0x08) and XMP (0x04) feature flags in VP8X header if present
      if (fourCC === 'VP8X' && chunkSize >= 1) {
        chunkBuf[8] = chunkBuf[8] & ~(0x08 | 0x04);
      }
      keptChunks.push(chunkBuf);
    }

    pos = endPos;
  }

  if (!hasBitstream || keptChunks.length === 0) {
    throw createStorageError('Invalid WebP image stream', 400, 'INVALID_IMAGE_DATA');
  }

  const body = Buffer.concat(keptChunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 4, 'ascii');
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write('WEBP', 8, 4, 'ascii');

  return Buffer.concat([riffHeader, body]);
}

function stripImageMetadata(buffer, mimeType) {
  if (mimeType === 'image/jpeg') {
    return stripJpegMetadata(buffer);
  }
  if (mimeType === 'image/png') {
    return stripPngMetadata(buffer);
  }
  if (mimeType === 'image/webp') {
    return stripWebpMetadata(buffer);
  }
  throw createStorageError('Unsupported image MIME type', 400, 'INVALID_IMAGE_TYPE');
}

function validateAndProcessImage({ buffer, originalName = '' }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createStorageError('Uploaded file is empty', 400, 'EMPTY_IMAGE');
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw createStorageError('Image exceeds maximum allowed size of 5 MB', 400, 'FILE_TOO_LARGE');
  }

  const detected = detectImageFormat(buffer);
  const sanitizedBuffer = stripImageMetadata(buffer, detected.mimeType);
  const sha256 = crypto.createHash('sha256').update(sanitizedBuffer).digest('hex');
  const key = `${crypto.randomUUID()}.${detected.ext}`;
  const cleanOriginalName = path.basename(String(originalName || '')).slice(0, 140);

  return {
    key,
    mimeType: detected.mimeType,
    ext: detected.ext,
    sizeBytes: sanitizedBuffer.length,
    buffer: sanitizedBuffer,
    sha256,
    originalName: cleanOriginalName,
  };
}

function signUploadToken(key, expSeconds) {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${key}:${expSeconds}`)
    .digest('hex');
}

function createSignedUploadUrl(key, { ttlSeconds = 900 } = {}) {
  const safeTtl = Math.max(60, Math.min(86400, Number(ttlSeconds) || 900));
  const exp = Math.floor(Date.now() / 1000) + safeTtl;
  const sig = signUploadToken(key, exp);
  return `/api/uploads/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
}

function createFleetUploadUrl(key) {
  return `/api/uploads/fleet/${encodeURIComponent(key)}`;
}

function verifySignedUploadParams(key, expRaw, sigRaw) {
  if (!key || !expRaw || !sigRaw) {
    return { valid: false, reason: 'Missing upload signature parameters' };
  }

  const expStr = String(expRaw).trim();
  const sigStr = String(sigRaw).trim();
  if (!/^\d+$/.test(expStr)) {
    return { valid: false, reason: 'Invalid expiration timestamp' };
  }

  const exp = Number(expStr);
  const now = Math.floor(Date.now() / 1000);
  if (exp < now) {
    return { valid: false, reason: 'Signed media URL has expired' };
  }

  const expectedSig = signUploadToken(key, exp);
  const actualBuf = Buffer.from(sigStr, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid media signature' };
  }

  return { valid: true };
}

async function storeUploadedImage({ buffer, originalName, uploadedBy, scope = 'fleet' }) {
  const normalizedScope = ALLOWED_SCOPES.includes(scope) ? scope : 'fleet';
  const processed = validateAndProcessImage({ buffer, originalName });

  const asset = await MediaAsset.create({
    key: processed.key,
    scope: normalizedScope,
    mimeType: processed.mimeType,
    sizeBytes: processed.sizeBytes,
    data: processed.buffer,
    sha256: processed.sha256,
    originalName: processed.originalName,
    uploadedBy,
  });

  return {
    id: asset._id.toString(),
    key: asset.key,
    scope: asset.scope,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    sha256: asset.sha256,
    fleetUrl: normalizedScope === 'fleet' ? createFleetUploadUrl(asset.key) : null,
    signedUrl: createSignedUploadUrl(asset.key),
    metadataStripped: true,
    createdAt: asset.createdAt,
  };
}

module.exports = {
  MAX_IMAGE_BYTES,
  detectImageFormat,
  stripImageMetadata,
  validateAndProcessImage,
  createSignedUploadUrl,
  createFleetUploadUrl,
  verifySignedUploadParams,
  storeUploadedImage,
};
