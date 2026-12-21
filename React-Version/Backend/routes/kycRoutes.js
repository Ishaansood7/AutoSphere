const express = require('express');
const multer = require('multer');
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploadLimiter } = require('../middleware/rateLimitMiddleware');
const { MAX_IMAGE_BYTES } = require('../services/storageService');
const { uploadKycDocument, getMyKycDocuments } = require('../controllers/kycController');

const router = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
}).any();

function handleKycFile(req, res, next) {
  uploadMiddleware(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'KYC document image exceeds maximum size of 5 MB',
          code: 'FILE_TOO_LARGE',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Invalid multipart upload',
        code: 'UPLOAD_ERROR',
      });
    }
    return next();
  });
}

router.get('/me', protect, authorize('customer', 'admin'), getMyKycDocuments);
router.post('/documents', protect, authorize('customer', 'admin'), uploadLimiter, handleKycFile, uploadKycDocument);

module.exports = router;

