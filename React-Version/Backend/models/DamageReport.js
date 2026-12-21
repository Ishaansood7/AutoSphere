const mongoose = require('mongoose');

const qcItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    beforeUrl: { type: String, trim: true, default: '' },
    qcStatus: { type: String, enum: ['Passed', 'Failed'], required: true },
    afterUrl: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, maxlength: 300, default: '' },
    repairCostInr: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const otherDamageSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 80 },
    photoUrl: { type: String, required: true, trim: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    repairCostInr: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const damageReportSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      unique: true,
      index: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    qcItems: {
      type: [qcItemSchema],
      default: [],
    },
    otherDamages: {
      type: [otherDamageSchema],
      default: [],
    },
    totalDamageCostInr: {
      type: Number,
      min: 0,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DamageReport', damageReportSchema);
