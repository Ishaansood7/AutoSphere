const mongoose = require('mongoose');

const PAYMENT_STATUSES = [
  'Created',
  'Authorized',
  'Captured',
  'Failed',
  'PartiallyRefunded',
  'Refunded',
];

const refundRecordSchema = new mongoose.Schema(
  {
    refundId: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 100 },
    reason: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Processed', 'Failed'],
      default: 'Processed',
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    from: { type: String, default: null },
    to: { type: String, required: true },
    source: { type: String, required: true },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['booking', 'pickup_balance', 'settlement_due'],
      default: 'booking',
      index: true,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      default: 'razorpay',
    },
    mode: {
      type: String,
      enum: ['test', 'live'],
      default: 'test',
    },
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    paymentId: {
      type: String,
      trim: true,
      default: undefined,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'Created',
    },
    method: {
      type: String,
      trim: true,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    refunds: {
      type: [refundRecordSchema],
      default: [],
    },
    refundedAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    rawEventIds: {
      type: [String],
      default: [],
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    failureReason: {
      type: String,
      default: '',
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    capturedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

paymentSchema.index(
  { paymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      paymentId: { $type: 'string', $gt: '' },
    },
  }
);

paymentSchema.index(
  { booking: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

paymentSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    booking: this.booking,
    user: this.user,
    provider: this.provider,
    mode: this.mode,
    orderId: this.orderId,
    paymentId: this.paymentId || null,
    amount: this.amount,
    amountPaise: this.amountPaise,
    currency: this.currency,
    status: this.status,
    method: this.method || null,
    refundedAmount: this.refundedAmount || 0,
    refunds: this.refunds || [],
    failureReason: this.failureReason || null,
    verifiedAt: this.verifiedAt,
    capturedAt: this.capturedAt,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('Payment', paymentSchema);
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
