const mongoose = require('mongoose');

const vehicleTelemetrySchema = new mongoose.Schema(
  {
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    lat: {
      type: Number,
      required: true,
      min: -90,
      max: 90,
    },
    lng: {
      type: Number,
      required: true,
      min: -180,
      max: 180,
    },
    odometerKm: {
      type: Number,
      required: true,
      min: 0,
    },
    fuelOrBatteryPercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    speedKmh: {
      type: Number,
      min: 0,
      max: 350,
      default: 0,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

vehicleTelemetrySchema.index({ vehicle: 1, recordedAt: -1 });

module.exports = mongoose.model('VehicleTelemetry', vehicleTelemetrySchema);
