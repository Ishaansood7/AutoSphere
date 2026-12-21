const mongoose = require('mongoose');

const corporateAccountSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    gstin: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 20,
    },
    billingAddress: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    billingEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    ownerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Suspended'],
      default: 'Pending',
      index: true,
    },
    creditLimitInr: {
      type: Number,
      min: 0,
      default: 0,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CorporateAccount', corporateAccountSchema);
