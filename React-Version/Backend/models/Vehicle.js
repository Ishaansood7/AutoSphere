const mongoose = require('mongoose');

const blackoutDateSchema = new mongoose.Schema(
  {
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const vehicleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    brand: {
      type: String,
      required: true,
      trim: true,
    },
    model: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    year: {
      type: Number,
      required: true,
    },
    location: {
      type: String,
      trim: true,
      default: 'Ludhiana Hub',
    },
    registrationNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: undefined,
    },
    status: {
      type: String,
      enum: ['Available', 'Maintenance', 'Retired'],
      default: 'Available',
    },
    transmission: {
      type: String,
      enum: ['Manual', 'Automatic'],
      required: true,
    },
    fuelType: {
      type: String,
      enum: ['Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG'],
      required: true,
    },
    seats: {
      type: Number,
      required: true,
      min: 1,
    },
    pricePerDay: {
      type: Number,
      required: true,
      min: 0,
    },
    deposit: {
      type: Number,
      min: 0,
      default: 5000,
    },
    mileageLimitPerDay: {
      type: Number,
      min: 0,
      default: 250,
    },
    extraKmChargeInr: {
      type: Number,
      min: 0,
      default: 12,
    },
    mileageRules: {
      type: [
        new mongoose.Schema(
          {
            minDays: { type: Number, required: true, min: 1 },
            maxDays: { type: Number, min: 1, default: null },
            kmPerDay: { type: Number, required: true, min: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    image: {
      type: String,
      required: true,
    },
    images: {
      type: [String],
      default: [],
    },
    qcBaselinePhotos: {
      type: [
        new mongoose.Schema(
          {
            label: { type: String, required: true, trim: true, maxlength: 60 },
            url: { type: String, required: true, trim: true, maxlength: 1000 },
            note: { type: String, trim: true, maxlength: 200, default: '' },
            updatedAt: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    description: {
      type: String,
      default: '',
    },
    features: {
      type: [String],
      default: [],
    },
    blackoutDates: {
      type: [blackoutDateSchema],
      default: [],
    },
    available: {
      type: Boolean,
      default: true,
    },
    // Internal monotonic counter bumped inside booking transactions to serialize per-vehicle locks.
    bookingLockSeq: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

vehicleSchema.virtual('branch').get(function () {
  return this.location;
});

vehicleSchema.index(
  { registrationNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      registrationNumber: { $type: 'string', $gt: '' },
    },
  }
);

vehicleSchema.pre('save', function () {
  if (this.status === 'Maintenance' || this.status === 'Retired') {
    this.available = false;
  } else if (this.isModified('available') && !this.isModified('status')) {
    this.status = this.available ? 'Available' : 'Maintenance';
  } else if (this.isModified('status') && this.status === 'Available' && !this.isModified('available')) {
    this.available = true;
  }

  if ((!Array.isArray(this.images) || this.images.length === 0) && this.image) {
    this.images = [this.image];
  }
});

module.exports = mongoose.model('Vehicle', vehicleSchema);
