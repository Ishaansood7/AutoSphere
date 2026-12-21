const mongoose = require('mongoose');

const pricingRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    ruleType: {
      type: String,
      enum: ['weekend', 'seasonal', 'demand', 'duration', 'hub'],
      required: true,
      index: true,
    },
    adjustmentPercent: {
      type: Number,
      required: true,
      min: -35,
      max: 60,
    },
    category: {
      type: String,
      trim: true,
      default: '',
    },
    hub: {
      type: String,
      trim: true,
      default: '',
    },
    daysOfWeek: {
      type: [Number],
      default: [5, 6, 0], // Fri, Sat, Sun (UTC)
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
    },
    minDays: {
      type: Number,
      min: 1,
      default: 1,
    },
    minUtilizationPercent: {
      type: Number,
      min: 0,
      max: 100,
      default: 75,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

pricingRuleSchema.index({ isActive: 1, ruleType: 1 });

module.exports = mongoose.model('PricingRule', pricingRuleSchema);
