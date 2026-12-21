const mongoose = require('mongoose');

const loyaltyCardSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    rewardType: {
      type: String,
      enum: ['percent', 'flat', 'free_addon'],
      required: true,
    },
    value: {
      type: Number,
      default: 0,
      min: 0,
    },
    freeAddonId: {
      type: String,
      enum: ['gps', 'delivery', 'child_seat', null],
      default: null,
    },
    assignedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    minTier: {
      type: String,
      enum: ['Bronze', 'Silver', 'Gold', 'Platinum'],
      default: 'Bronze',
    },
    minSpendInr: {
      type: Number,
      min: 0,
      default: 0,
    },
    minDays: {
      type: Number,
      min: 1,
      default: 1,
    },
    allowedCategories: {
      type: [String],
      default: [],
    },
    maxDiscountInr: {
      type: Number,
      min: 0,
      default: 5000,
    },
    maxUsesTotal: {
      type: Number,
      min: 1,
      default: 1,
    },
    maxUsesPerUser: {
      type: Number,
      min: 1,
      default: 1,
    },
    usedCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    startsAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Paused', 'Revoked'],
      default: 'Active',
      index: true,
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
  },
  { timestamps: true }
);

loyaltyCardSchema.index({ assignedUser: 1, status: 1, expiresAt: 1 });

module.exports = mongoose.model('LoyaltyCard', loyaltyCardSchema);
