const crypto = require('node:crypto');
const KycDocument = require('../models/KycDocument');
const Booking = require('../models/Booking');
const { validateAndProcessImage } = require('./storageService');
const logger = require('./logger');

let kycCleanupTimer = null;

function getKycRetentionDays() {
  const days = Number(process.env.KYC_RETENTION_DAYS ?? 90);
  return Number.isFinite(days) && days >= 1 ? days : 90;
}

function getEncryptionKey() {
  const raw = process.env.KYC_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!raw) {
    throw new Error('KYC encryption secret unavailable (missing JWT_SECRET or KYC_ENCRYPTION_KEY)');
  }
  return crypto
    .createHmac('sha256', raw)
    .update('autosphere-kyc-aes-256-gcm')
    .digest();
}

function encryptBuffer(plainBuffer) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptBuffer(blob) {
  if (!blob || !blob.iv || !blob.tag || !blob.ciphertext) {
    const err = new Error('KYC encrypted payload has been purged or is missing');
    err.statusCode = 404;
    err.code = 'KYC_PAYLOAD_UNAVAILABLE';
    throw err;
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(blob.iv, 'base64');
  const tag = Buffer.from(blob.tag, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function normalizeDocumentNumber(raw) {
  return String(raw || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

function validateIndianDocumentFormat(documentType, documentNumber) {
  const normalized = normalizeDocumentNumber(documentNumber);
  if (!normalized || normalized.length < 6) {
    const err = new Error('Enter a valid document number');
    err.statusCode = 400;
    err.code = 'INVALID_DOCUMENT_FORMAT';
    throw err;
  }

  if (documentType === 'driving_license') {
    const dlRegex = /^[A-Z]{2}[0-9]{2}(19|20)[0-9]{2}[0-9]{6,7}$/;
    if (!dlRegex.test(normalized)) {
      const err = new Error(
        'Invalid Indian Driving License format. Expected RTO format like PB10 20220094321 (State + RTO + Year + 6-7 digits).'
      );
      err.statusCode = 400;
      err.code = 'INVALID_DOCUMENT_FORMAT';
      throw err;
    }
    return { valid: true, normalized, flag: 'Indian RTO DL format verified' };
  }

  if (documentType === 'govt_id') {
    const isPan = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalized);
    const isPassport = /^[A-Z][0-9]{7}$/.test(normalized);
    const isAadhaar = /^[0-9]{12}$/.test(normalized);
    const isVoterId = /^[A-Z]{3}[0-9]{7}$/.test(normalized);
    if (!isPan && !isPassport && !isAadhaar && !isVoterId) {
      const err = new Error(
        'Invalid Government ID format. Supported Indian IDs: 12-digit Aadhaar, PAN (ABCDE1234F), Passport (A1234567), or Voter ID.'
      );
      err.statusCode = 400;
      err.code = 'INVALID_DOCUMENT_FORMAT';
      throw err;
    }
    const idKind = isPan ? 'PAN' : isPassport ? 'Passport' : isAadhaar ? 'Aadhaar' : 'Voter ID';
    return { valid: true, normalized, flag: `Indian ${idKind} format verified` };
  }

  return { valid: true, normalized, flag: 'Format checked' };
}

function hashDocumentNumber(documentType, normalizedNumber) {
  const key = getEncryptionKey();
  return crypto
    .createHmac('sha256', key)
    .update(`${documentType}:${normalizedNumber}`)
    .digest('hex');
}

async function runAutomatedKycPrecheck({
  documentType,
  normalizedNumber,
  expiryDate,
  issuingAuthority,
}) {
  const flags = [];
  let provider = 'format_precheck';
  let providerVerified = false;

  const url = String(process.env.KYC_PROVIDER_URL || '').trim();
  const apiKey = String(process.env.KYC_PROVIDER_API_KEY || '').trim();

  if (url && apiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          documentType,
          documentNumber: normalizedNumber,
          expiryDate,
          issuingAuthority,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const result = await resp.json();
        provider = 'parivahan_api';
        providerVerified = Boolean(result?.verified);
        flags.push(providerVerified ? 'External registry verified' : 'External registry mismatch');
      } else {
        flags.push('External registry unavailable — queued for manual review');
      }
    } catch {
      flags.push('External registry timeout — queued for manual review');
    }
  }

  return { provider, providerVerified, flags };
}

async function checkDriverLicenseEligibility(userId, requiredThroughDate = new Date()) {
  if (!userId) {
    return { eligible: false, code: 'KYC_DL_REQUIRED', reason: 'Authentication required' };
  }
  const latestVerifiedDl = await KycDocument.findOne({
    user: userId,
    documentType: 'driving_license',
    status: 'Verified',
  })
    .sort({ expiryDate: -1 })
    .lean();

  if (!latestVerifiedDl) {
    return {
      eligible: false,
      code: 'KYC_DL_REQUIRED',
      reason: 'A verified Driving License is required before vehicle pickup handover.',
    };
  }

  const requiredDate = new Date(requiredThroughDate);
  if (new Date(latestVerifiedDl.expiryDate).getTime() < requiredDate.getTime()) {
    return {
      eligible: false,
      code: 'KYC_DL_EXPIRED',
      reason: 'Your verified Driving License expires before the trip return date. Please upload a renewed license.',
    };
  }

  return {
    eligible: true,
    document: latestVerifiedDl,
  };
}

function maskDocumentNumber(raw) {
  const normalized = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (normalized.length <= 4) {
    return normalized ? `****${normalized}` : '****';
  }
  return `${'*'.repeat(Math.min(10, normalized.length - 4))}${normalized.slice(-4)}`;
}

async function submitKycDocument({
  userId,
  documentType,
  documentNumber,
  issuingAuthority = '',
  expiryDate,
  buffer,
  originalName = '',
}) {
  const parsedExpiry = new Date(expiryDate);
  if (Number.isNaN(parsedExpiry.getTime()) || parsedExpiry.getTime() <= Date.now()) {
    const err = new Error('Document expiry date must be in the future');
    err.statusCode = 400;
    err.code = 'EXPIRED_DOCUMENT';
    throw err;
  }

  const formatCheck = validateIndianDocumentFormat(documentType, documentNumber);
  const documentNumberHash = hashDocumentNumber(documentType, formatCheck.normalized);

  const duplicateOtherUser = await KycDocument.findOne({
    documentNumberHash,
    user: { $ne: userId },
    status: { $in: ['Pending', 'Verified'] },
  }).select('_id');
  if (duplicateOtherUser) {
    const err = new Error('This document is already registered to another AutoSphere account');
    err.statusCode = 409;
    err.code = 'DUPLICATE_KYC_DOCUMENT';
    throw err;
  }

  const processed = validateAndProcessImage({ buffer, originalName });
  const encryptedPayload = encryptBuffer(processed.buffer);
  const documentNumberEncrypted = encryptBuffer(Buffer.from(formatCheck.normalized, 'utf8'));
  const documentNumberMasked = maskDocumentNumber(formatCheck.normalized);
  const retainUntil = new Date(Date.now() + getKycRetentionDays() * 24 * 60 * 60 * 1000);

  const precheck = await runAutomatedKycPrecheck({
    documentType,
    normalizedNumber: formatCheck.normalized,
    expiryDate: parsedExpiry.toISOString(),
    issuingAuthority,
  });

  const verificationChecks = {
    formatValid: true,
    expiryValid: true,
    duplicateFree: true,
    provider: precheck.provider,
    providerVerified: precheck.providerVerified,
    flags: [formatCheck.flag, ...precheck.flags],
    checkedAt: new Date(),
  };

  const doc = await KycDocument.create({
    user: userId,
    documentType,
    documentNumberMasked,
    documentNumberEncrypted,
    documentNumberHash,
    issuingAuthority: String(issuingAuthority || '').trim().slice(0, 120),
    expiryDate: parsedExpiry,
    mimeType: processed.mimeType,
    sizeBytes: processed.sizeBytes,
    sha256: processed.sha256,
    encryptedPayload,
    status: precheck.providerVerified ? 'Verified' : 'Pending',
    reviewedAt: precheck.providerVerified ? new Date() : null,
    verificationChecks,
    consentAcceptedAt: new Date(),
    retainUntil,
  });

  return doc;
}

/**
 * Purge encrypted document bytes past `retainUntil` when the user has no active rental hold.
 */
async function purgeExpiredKycDocuments(now = new Date()) {
  const candidates = await KycDocument.find({
    status: { $ne: 'Purged' },
    retainUntil: { $lte: now },
  }).select('_id user status');

  let purgedCount = 0;
  for (const doc of candidates) {
    const activeCount = await Booking.countDocuments({
      user: doc.user,
      status: { $in: ['Pending', 'Confirmed', 'Active'] },
    });
    if (activeCount > 0) {
      continue;
    }

    await KycDocument.updateOne(
      { _id: doc._id },
      {
        $set: {
          status: 'Purged',
          purgedAt: now,
          encryptedPayload: null,
          documentNumberEncrypted: null,
        },
      }
    );
    purgedCount += 1;
  }

  if (purgedCount > 0) {
    logger.info('kyc.retention_purged', { purgedCount });
  }
  return purgedCount;
}

function startKycRetentionJob() {
  if (kycCleanupTimer) return;
  const intervalMs = 12 * 60 * 60 * 1000;
  kycCleanupTimer = setInterval(() => {
    purgeExpiredKycDocuments().catch((err) => {
      logger.error('kyc.retention_job_error', { message: err.message });
    });
  }, intervalMs);
  if (typeof kycCleanupTimer.unref === 'function') {
    kycCleanupTimer.unref();
  }
}

function stopKycRetentionJob() {
  if (kycCleanupTimer) {
    clearInterval(kycCleanupTimer);
    kycCleanupTimer = null;
  }
}

module.exports = {
  encryptBuffer,
  decryptBuffer,
  maskDocumentNumber,
  normalizeDocumentNumber,
  validateIndianDocumentFormat,
  hashDocumentNumber,
  checkDriverLicenseEligibility,
  submitKycDocument,
  purgeExpiredKycDocuments,
  startKycRetentionJob,
  stopKycRetentionJob,
};

