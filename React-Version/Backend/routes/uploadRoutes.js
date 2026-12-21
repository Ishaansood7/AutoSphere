const express = require('express');
const MediaAsset = require('../models/MediaAsset');
const { verifySignedUploadParams } = require('../services/storageService');

const router = express.Router();
const SAFE_KEY_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

function sendMediaBuffer(res, asset, cacheControl) {
  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('Content-Length', asset.data.length);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', cacheControl);
  return res.status(200).send(asset.data);
}

// GET /api/uploads/fleet/:key — catalog fleet images scoped to verified fleet uploads
router.get('/fleet/:key', async (req, res) => {
  try {
    const key = String(req.params.key || '').trim();
    if (!SAFE_KEY_REGEX.test(key)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media asset key',
        code: 'INVALID_ASSET_KEY',
      });
    }

    const asset = await MediaAsset.findOne({ key, scope: 'fleet' });
    if (!asset) {
      return res.status(404).json({
        success: false,
        message: 'Media asset not found',
        code: 'ASSET_NOT_FOUND',
      });
    }

    return sendMediaBuffer(res, asset, 'public, max-age=86400');
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to serve fleet media asset',
    });
  }
});

// GET /api/uploads/:key?exp=&sig= — HMAC signed URL endpoint for time-bounded access
router.get('/:key', async (req, res) => {
  try {
    const key = String(req.params.key || '').trim();
    if (!SAFE_KEY_REGEX.test(key)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media asset key',
        code: 'INVALID_ASSET_KEY',
      });
    }

    const verification = verifySignedUploadParams(key, req.query.exp, req.query.sig);
    if (!verification.valid) {
      return res.status(403).json({
        success: false,
        message: verification.reason,
        code: 'INVALID_UPLOAD_SIGNATURE',
      });
    }

    const asset = await MediaAsset.findOne({ key });
    if (!asset) {
      return res.status(404).json({
        success: false,
        message: 'Media asset not found',
        code: 'ASSET_NOT_FOUND',
      });
    }

    return sendMediaBuffer(res, asset, 'private, max-age=300');
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to serve signed media asset',
    });
  }
});

module.exports = router;
