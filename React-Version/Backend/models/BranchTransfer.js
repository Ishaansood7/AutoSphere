const mongoose = require('mongoose');

const branchTransferSchema = new mongoose.Schema(
  {
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    fromBranch: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    toBranch: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    scheduledAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['Scheduled', 'InTransit', 'Completed', 'Cancelled'],
      default: 'Scheduled',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BranchTransfer', branchTransferSchema);
