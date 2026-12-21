const mongoose = require('mongoose');

const encryptedBlobSchema = new mongoose.Schema(
  {
    iv: { type: String, required: true },
    tag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false }
);

const kycDocumentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: ['driving_license', 'govt_id'],
      required: true,
    },
    documentNumberMasked: {
      type: String,
      required: true,
      trim: true,
    },
    documentNumberEncrypted: {
      type: encryptedBlobSchema,
      default: null,
      select: false,
    },
    documentNumberHash: {
      type: String,
      default: null,
      index: true,
      select: false,
    },
    issuingAuthority: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
    mimeType: {
      type: String,
      enum: ['image/jpeg', 'image/png', 'image/webp'],
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: 5 * 1024 * 1024,
    },
    sha256: {
      type: String,
      required: true,
    },
    encryptedPayload: {
      type: encryptedBlobSchema,
      default: null,
      select: false,
    },
    status: {
      type: String,
      enum: ['Pending', 'Verified', 'Rejected', 'Purged'],
      default: 'Pending',
      index: true,
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    verificationChecks: {
      type: new mongoose.Schema(
        {
          formatValid: { type: Boolean, default: false },
          expiryValid: { type: Boolean, default: false },
          duplicateFree: { type: Boolean, default: false },
          provider: {
            type: String,
            enum: ['manual', 'format_precheck', 'parivahan_api'],
            default: 'format_precheck',
          },
          providerVerified: { type: Boolean, default: false },
          flags: { type: [String], default: [] },
          checkedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    consentAcceptedAt: {
      type: Date,
      required: true,
    },
    retainUntil: {
      type: Date,
      required: true,
      index: true,
    },
    purgedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

kycDocumentSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    _id: this._id,
    user: this.user,
    documentType: this.documentType,
    documentNumberMasked: this.documentNumberMasked,
    issuingAuthority: this.issuingAuthority,
    expiryDate: this.expiryDate,
    mimeType: this.mimeType,
    sizeBytes: this.sizeBytes,
    status: this.status,
    rejectionReason: this.rejectionReason || '',
    verificationChecks: this.verificationChecks || null,
    reviewedAt: this.reviewedAt,
    consentAcceptedAt: this.consentAcceptedAt,
    retainUntil: this.retainUntil,
    purgedAt: this.purgedAt,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('KycDocument', kycDocumentSchema);

