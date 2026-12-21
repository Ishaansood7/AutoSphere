const mongoose = require('mongoose');

const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Active', 'Completed', 'Cancelled'];
const PAYMENT_STATUSES = ['Unpaid', 'PartiallyPaid', 'Paid', 'Refunded'];

const BOOKING_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Active', 'Cancelled'],
  Active: ['Completed'],
  Completed: [],
  Cancelled: [],
};

function isValidBookingTransition(fromStatus, toStatus) {
  if (!fromStatus || !toStatus) return false;
  const allowed = BOOKING_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function assertValidBookingTransition(fromStatus, toStatus) {
  if (!isValidBookingTransition(fromStatus, toStatus)) {
    const err = new Error(`Illegal booking status transition from ${fromStatus} to ${toStatus}`);
    err.statusCode = 400;
    err.code = 'INVALID_STATUS_TRANSITION';
    throw err;
  }
}

const addOnBreakdownSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    label: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const priceBreakdownSchema = new mongoose.Schema(
  {
    currency: { type: String, enum: ['INR'], default: 'INR' },
    days: { type: Number, required: true, min: 1 },
    dailyRate: { type: Number, required: true, min: 0 },
    baseDailyRate: { type: Number, min: 0, default: 0 },
    dynamicMultiplier: { type: Number, min: 0, default: 1 },
    dynamicAdjustmentAmount: { type: Number, default: 0 },
    dynamicAdjustments: {
      type: [
        new mongoose.Schema(
          {
            name: { type: String, trim: true },
            ruleType: { type: String, trim: true },
            percent: { type: Number },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    baseSubtotal: { type: Number, required: true, min: 0 },
    protectionPlan: { type: String, enum: ['basic', 'standard', 'premium'], default: 'basic' },
    protectionDailyRate: { type: Number, required: true, min: 0 },
    protectionSubtotal: { type: Number, required: true, min: 0 },
    addOns: { type: [addOnBreakdownSchema], default: [] },
    addonsSubtotal: { type: Number, required: true, min: 0 },
    serviceFee: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, required: true, min: 0, default: 0 },
    discountSource: { type: String, enum: ['none', 'loyalty', 'campaign', 'loyalty_card'], default: 'none' },
    loyaltyTier: { type: String, default: null },
    campaignCode: { type: String, default: null },
    taxRatePercent: { type: Number, required: true, min: 0, default: 0 },
    taxAmount: { type: Number, required: true, min: 0, default: 0 },
    securityDeposit: { type: Number, required: true, min: 0, default: 0 },
    rentalTotal: { type: Number, required: true, min: 0 },
    grandTotalWithDeposit: { type: Number, required: true, min: 0 },
    paymentPlan: { type: String, enum: ['full', 'deposit_first'], default: 'full' },
    upfrontPayableInr: { type: Number, min: 0, default: 0 },
    remainingRentalBalanceInr: { type: Number, min: 0, default: 0 },
    kmPerDay: { type: Number, min: 0, default: 250 },
    allowedTotalKm: { type: Number, min: 0, default: 250 },
    extraKmChargeInr: { type: Number, min: 0, default: 12 },
  },
  { _id: false }
);

const cancellationSchema = new mongoose.Schema(
  {
    reason: { type: String, trim: true, default: '' },
    fee: { type: Number, min: 0, default: 0 },
    refundPercentage: { type: Number, min: 0, max: 100, default: 100 },
    refundAmount: { type: Number, min: 0, default: 0 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['customer', 'admin', 'system'], default: 'customer' },
    cancelledAt: { type: Date, default: null },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    pickupDate: {
      type: Date,
      required: true,
    },
    returnDate: {
      type: Date,
      required: true,
    },
    pickupLocation: {
      type: String,
      required: true,
      trim: true,
    },
    dropoffLocation: {
      type: String,
      required: true,
      trim: true,
    },
    totalDays: {
      type: Number,
      required: true,
      min: 1,
    },
    totalPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
    },
    protectionPlan: {
      type: String,
      enum: ['basic', 'standard', 'premium'],
      default: 'basic',
    },
    addOns: {
      type: [String],
      default: [],
    },
    priceBreakdown: {
      type: priceBreakdownSchema,
      default: null,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'Pending',
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'Unpaid',
    },
    paymentPlan: {
      type: String,
      enum: ['full', 'deposit_first'],
      default: 'full',
    },
    balancePaymentStatus: {
      type: String,
      enum: ['None', 'DueAtPickup', 'PaidOnline', 'CollectedAtHub'],
      default: 'None',
    },
    balanceCollectedAt: {
      type: Date,
      default: null,
    },
    balanceCollectionMethod: {
      type: String,
      trim: true,
      default: '',
    },
    holdExpiresAt: {
      type: Date,
      default: null,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    cancellation: {
      type: cancellationSchema,
      default: null,
    },
    agreementAcceptedAt: {
      type: Date,
      default: null,
    },
    depositStatus: {
      type: String,
      enum: ['Uncollected', 'Held', 'PartiallyDeducted', 'Released'],
      default: 'Uncollected',
    },
    alerts: {
      confirmationSentAt: { type: Date, default: null },
      returnReminderSentAt: { type: Date, default: null },
      cancellationSentAt: { type: Date, default: null },
      settlementSentAt: { type: Date, default: null },
      depositRefundSentAt: { type: Date, default: null },
    },
    settlement: {
      type: new mongoose.Schema(
        {
          odometerStartKm: { type: Number, min: 0, default: null },
          odometerEndKm: { type: Number, min: 0, default: null },
          actualDistanceKm: { type: Number, min: 0, default: 0 },
          allowedDistanceKm: { type: Number, min: 0, default: 0 },
          extraKm: { type: Number, min: 0, default: 0 },
          extraKmRateInr: { type: Number, min: 0, default: 12 },
          extraKmFee: { type: Number, min: 0, default: 0 },
          lateFee: { type: Number, min: 0, default: 0 },
          fuelFee: { type: Number, min: 0, default: 0 },
          damageFee: { type: Number, min: 0, default: 0 },
          damageItems: {
            type: [
              new mongoose.Schema(
                {
                  label: { type: String, trim: true, default: '' },
                  reason: { type: String, trim: true, default: '' },
                  repairCostInr: { type: Number, min: 0, default: 0 },
                  beforeUrl: { type: String, trim: true, default: '' },
                  afterUrl: { type: String, trim: true, default: '' },
                },
                { _id: false }
              ),
            ],
            default: [],
          },
          tollOrFineFee: { type: Number, min: 0, default: 0 },
          totalPendingCharges: { type: Number, min: 0, default: 0 },
          inspectionPassed: { type: Boolean, default: false },
          inspectionChecklist: {
            exteriorClean: { type: Boolean, default: false },
            interiorClean: { type: Boolean, default: false },
            tiresAndLightsOk: { type: Boolean, default: false },
            documentsAndKeysReturned: { type: Boolean, default: false },
            fastagIntact: { type: Boolean, default: false },
          },
          dueDeadlineAt: { type: Date, default: null },
          settlementPaymentStatus: {
            type: String,
            enum: ['None', 'Pending', 'Paid', 'DeductedFromDeposit'],
            default: 'None',
          },
          depositHeld: { type: Number, min: 0, default: 0 },
          depositDeducted: { type: Number, min: 0, default: 0 },
          depositRefunded: { type: Number, min: 0, default: 0 },
          depositRefundStatus: {
            type: String,
            enum: ['None', 'PendingInspection', 'ReadyToRefund', 'Refunded', 'PartiallyRefunded'],
            default: 'None',
          },
          refundedAt: { type: Date, default: null },
          razorpayRefundId: { type: String, trim: true, default: '' },
          notes: { type: String, trim: true, maxlength: 500, default: '' },
          settledAt: { type: Date, default: null },
          settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

bookingSchema.index({ vehicle: 1, status: 1, pickupDate: 1, returnDate: 1 });
bookingSchema.index({ status: 1, paymentStatus: 1, holdExpiresAt: 1 });
bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

module.exports = mongoose.model('Booking', bookingSchema);
module.exports.BOOKING_STATUSES = BOOKING_STATUSES;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
module.exports.BOOKING_TRANSITIONS = BOOKING_TRANSITIONS;
module.exports.isValidBookingTransition = isValidBookingTransition;
module.exports.assertValidBookingTransition = assertValidBookingTransition;
