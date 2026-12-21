const mongoose = require('mongoose');

const loyaltyRedemptionSchema = new mongoose.Schema(
  {
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoyaltyCard',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      unique: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    discountInr: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['Reserved', 'Redeemed', 'Released'],
      default: 'Reserved',
      index: true,
    },
  },
  { timestamps: true }
);

loyaltyRedemptionSchema.index({ card: 1, user: 1, status: 1 });

module.exports = mongoose.model('LoyaltyRedemption', loyaltyRedemptionSchema);
