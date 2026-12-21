const KycDocument = require('../models/KycDocument');
const User = require('../models/User');
const { POLICY_VERSION } = require('../services/legalConfigService');
const { submitKycDocument, checkDriverLicenseEligibility } = require('../services/kycService');

// POST /api/kyc/documents
const uploadKycDocument = async (req, res) => {
  try {
    const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'Please attach a JPEG, PNG, or WebP image of your document.',
        code: 'NO_FILE_PROVIDED',
      });
    }

    const { documentType, documentNumber, issuingAuthority, expiryDate, consentAccepted } = req.body || {};

    if (!['driving_license', 'govt_id'].includes(documentType)) {
      return res.status(400).json({
        success: false,
        message: 'documentType must be driving_license or govt_id',
        code: 'VALIDATION_ERROR',
      });
    }

    if (!documentNumber || String(documentNumber).trim().length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Valid documentNumber is required',
        code: 'VALIDATION_ERROR',
      });
    }

    if (!expiryDate) {
      return res.status(400).json({
        success: false,
        message: 'Document expiryDate is required',
        code: 'VALIDATION_ERROR',
      });
    }

    if (consentAccepted !== true && consentAccepted !== 'true') {
      return res.status(400).json({
        success: false,
        message: 'Explicit KYC verification consent is required',
        code: 'CONSENT_REQUIRED',
      });
    }

    const doc = await submitKycDocument({
      userId: req.user._id,
      documentType,
      documentNumber,
      issuingAuthority,
      expiryDate,
      buffer: file.buffer,
      originalName: file.originalname,
    });

    await User.updateOne(
      { _id: req.user._id },
      {
        $push: {
          consents: {
            consentType: 'kyc',
            version: POLICY_VERSION,
            accepted: true,
            acceptedAt: doc.consentAcceptedAt,
            ip: req.ip || req.socket?.remoteAddress || '',
            userAgent: String(req.get('user-agent') || '').slice(0, 300),
          },
        },
      }
    );

    return res.status(201).json({
      success: true,
      message:
        doc.status === 'Verified'
          ? 'KYC document automatically verified and encrypted at rest'
          : 'KYC document uploaded, format pre-checked, and encrypted at rest for staff verification',
      document: doc.toSafeJSON(),
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to upload KYC document',
      code: err.code || 'KYC_UPLOAD_ERROR',
    });
  }
};

// GET /api/kyc/me
const getMyKycDocuments = async (req, res) => {
  try {
    const [docs, dlStatus] = await Promise.all([
      KycDocument.find({ user: req.user._id }).sort({ createdAt: -1 }),
      checkDriverLicenseEligibility(req.user._id),
    ]);
    return res.status(200).json({
      success: true,
      count: docs.length,
      documents: docs.map((d) => d.toSafeJSON()),
      dlStatus,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch KYC status',
    });
  }
};

module.exports = {
  uploadKycDocument,
  getMyKycDocuments,
};

