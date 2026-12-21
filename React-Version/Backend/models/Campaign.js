const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    kind: {
      type: String,
      enum: ['campaign', 'referral'],
      default: 'campaign',
    },
    discountType: {
      type: String,
      enum: ['percent', 'flat'],
      required: true,
    },
    value: {
      type: Number,
      required: true,
      min: 1,
    },
    minSpendInr: {
      type: Number,
      min: 0,
      default: 0,
    },
    maxDiscountInr: {
      type: Number,
      min: 0,
      default: 5000,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    maxUses: {
      type: Number,
      min: 1,
      default: 100,
    },
    usedCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Campaign', campaignSchema);
