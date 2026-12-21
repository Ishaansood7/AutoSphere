const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Campaign = require('../models/Campaign');
const Hub = require('../models/Hub');
const VehicleTelemetry = require('../models/VehicleTelemetry');
const { checkDriverLicenseEligibility } = require('../services/kycService');
const { sendBookingCancellationEmail } = require('../services/emailService');
const {
  resolveBookingDiscount,
  reserveLoyaltyCardUsage,
  releaseLoyaltyCardUsage,
} = require('../services/loyaltyService');
const {
  BOOKING_STATUSES,
  assertValidBookingTransition,
} = require('../models/Booking');
const {
  DAY_MS,
  getMaxBookingDays,
  parseUtcDate,
  validateBookingDateRange,
  checkVehicleAvailability,
} = require('../services/availabilityService');
const {
  evaluateDynamicPricing,
  calculateBookingQuote,
} = require('../services/pricingService');
const {
  computeHoldExpiresAt,
} = require('../services/holdExpiryService');
const { recordAuditLog } = require('../services/auditService');
const { getOperatingEntity, POLICY_VERSION, renderRentalAgreementHtml } = require('../services/legalConfigService');

const vehicleMutexes = new Map();

function createHttpError(statusCode, message, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function getCancelCutoffHours() {
  const raw = Number(process.env.BOOKING_CANCEL_CUTOFF_HOURS ?? 24);
  return Number.isFinite(raw) && raw >= 0 ? raw : 24;
}

function isOwnerOrAdmin(booking, reqUser) {
  if (!reqUser) return false;
  if (reqUser.role === 'admin') return true;
  const bookingUserId = booking.user && booking.user._id ? booking.user._id : booking.user;
  return bookingUserId.toString() === reqUser._id.toString();
}

/**
 * Serialize writes per vehicle in-process and pair with a MongoDB replica-set transaction
 * (with automatic standalone fallback for local non-replica-set Mongo).
 */
async function withVehicleMutex(vehicleId, fn) {
  const key = String(vehicleId);
  const previous = vehicleMutexes.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  vehicleMutexes.set(key, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (vehicleMutexes.get(key) === chained) {
      vehicleMutexes.delete(key);
    }
  }
}

function isReplicaSetUnsupportedError(err) {
  if (!err) return false;
  const msg = String(err.message || '');
  return (
    err.code === 20 ||
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support retryable writes')
  );
}

async function runAtomicVehicleOperation(vehicleId, operation) {
  return withVehicleMutex(vehicleId, async () => {
    const session = await mongoose.startSession();
    try {
      let result;
      try {
        await session.withTransaction(async () => {
          result = await operation(session);
        });
        return result;
      } catch (err) {
        if (isReplicaSetUnsupportedError(err)) {
          return await operation(null);
        }
        throw err;
      }
    } finally {
      await session.endSession();
    }
  });
}

function extractVehicleSummary(vehicle) {
  return {
    id: vehicle._id,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    location: vehicle.location,
    registrationNumber: vehicle.registrationNumber || null,
    pricePerDay: vehicle.pricePerDay,
    deposit: vehicle.deposit ?? 5000,
    mileageLimitPerDay: vehicle.mileageLimitPerDay ?? 250,
    status: vehicle.status,
  };
}

// GET/POST /api/bookings/quote (public pre-checkout server quote)
const getBookingQuote = async (req, res) => {
  try {
    const source = { ...(req.query || {}), ...(req.body || {}) };
    const {
      vehicleId,
      protectionPlan = 'basic',
      paymentPlan = 'full',
      addOns = [],
      campaignCode = '',
    } = source;
    const pickupInput = source.pickupDate || source.from;
    const returnInput = source.returnDate || source.to;

    if (!vehicleId || !mongoose.Types.ObjectId.isValid(vehicleId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid vehicleId is required',
        code: 'INVALID_VEHICLE_ID',
      });
    }

    const vehicle = await Vehicle.findById(vehicleId);
    if (!vehicle) {
      return res.status(404).json({
        success: false,
        message: 'Vehicle not found',
        code: 'VEHICLE_NOT_FOUND',
      });
    }

    const { pickupDate, returnDate } = validateBookingDateRange(pickupInput, returnInput);
    const dynamicPricing = await evaluateDynamicPricing({
      vehicle,
      pickupDate,
      returnDate,
      pickupLocation: source.pickupLocation || vehicle.location,
    });
    const baseQuote = calculateBookingQuote({
      vehicle,
      pickupDate,
      returnDate,
      protectionPlan,
      addOns,
      dynamicPricing,
    });
    const discount = await resolveBookingDiscount({
      userId: req.user?._id,
      subtotalInr: baseQuote.preDiscountSubtotal,
      totalDays: baseQuote.days,
      vehicleCategory: vehicle.category,
      selectedAddOns: baseQuote.addOnIds,
      campaignCode,
    });
    const quote = calculateBookingQuote({
      vehicle,
      pickupDate,
      returnDate,
      protectionPlan,
      paymentPlan,
      addOns,
      dynamicPricing,
      ...discount,
    });
    const availability = await checkVehicleAvailability(vehicle, pickupDate, returnDate);

    return res.status(200).json({
      success: true,
      available: availability.available,
      unavailableReason: availability.reason,
      conflicts: availability.conflicts,
      vehicle: extractVehicleSummary(vehicle),
      quote,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to compute booking quote',
      code: err.code || 'QUOTE_ERROR',
    });
  }
};

// GET /api/bookings/:id/quote (authenticated owner/admin quote or extension quote)
const getBookingByIdQuote = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    if (!isOwnerOrAdmin(booking, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
      });
    }

    const newReturnInput = req.query.newReturnDate;
    if (newReturnInput) {
      if (!booking.vehicle) {
        return res.status(404).json({ success: false, message: 'Vehicle not found' });
      }
      const { date: updatedReturn } = parseUtcDate(newReturnInput, 'newReturnDate');
      if (updatedReturn <= booking.returnDate) {
        return res.status(400).json({
          success: false,
          message: 'New return date must be later than the current return date',
        });
      }
      const totalDays = Math.max(
        1,
        Math.ceil((updatedReturn.getTime() - booking.pickupDate.getTime()) / DAY_MS)
      );
      if (totalDays > getMaxBookingDays()) {
        return res.status(400).json({
          success: false,
          message: `Maximum rental duration is ${getMaxBookingDays()} days`,
        });
      }

      const availability = await checkVehicleAvailability(
        booking.vehicle,
        booking.pickupDate,
        updatedReturn,
        { excludeBookingId: booking._id }
      );
      const quote = calculateBookingQuote({
        vehicle: booking.vehicle,
        pickupDate: booking.pickupDate,
        returnDate: updatedReturn,
        protectionPlan: booking.protectionPlan,
        addOns: booking.addOns,
        dailyRateOverride: booking.priceBreakdown?.dailyRate ?? booking.vehicle.pricePerDay,
      });

      return res.status(200).json({
        success: true,
        available: availability.available,
        unavailableReason: availability.reason,
        quote,
      });
    }

    return res.status(200).json({
      success: true,
      quote: booking.priceBreakdown || {
        currency: booking.currency || 'INR',
        days: booking.totalDays,
        rentalTotal: booking.totalPrice,
      },
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to compute booking quote',
    });
  }
};

// POST /api/bookings
const createBooking = async (req, res) => {
  try {
    const body = req.body || {};
    const {
      userId,
      vehicleId,
      pickupDate: pickupInput,
      returnDate: returnInput,
      pickupLocation,
      dropoffLocation,
      protectionPlan = 'basic',
      paymentPlan = 'full',
      addOns = [],
      agreementAccepted = false,
      campaignCode = '',
    } = body;

    if (
      req.user.role !== 'admin' &&
      userId !== undefined &&
      userId !== null &&
      String(userId) !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: cannot create a booking for another user',
        code: 'FORBIDDEN',
      });
    }

    const targetUserId =
      req.user.role === 'admin' && userId ? userId : req.user._id;

    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res.status(400).json({ success: false, message: 'Invalid target userId' });
    }

    if (!vehicleId || !pickupInput || !returnInput || !pickupLocation || !String(pickupLocation).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide vehicleId, pickupDate, returnDate, and pickupLocation',
        code: 'VALIDATION_ERROR',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid vehicleId',
        code: 'INVALID_VEHICLE_ID',
      });
    }

    const { pickupDate, returnDate } = validateBookingDateRange(pickupInput, returnInput);

    const targetUser = await User.findById(targetUserId);
    if (!targetUser || !targetUser.isActive) {
      return res.status(404).json({
        success: false,
        message: 'User not found or inactive',
        code: 'USER_NOT_FOUND',
      });
    }

    const rawIdempotencyKey =
      req.get('Idempotency-Key') || req.get('X-Idempotency-Key') || body.idempotencyKey;
    const idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim()
        ? rawIdempotencyKey.trim().slice(0, 128)
        : undefined;

    if (idempotencyKey) {
      const existingByKey = await Booking.findOne({
        user: targetUserId,
        idempotencyKey,
      }).populate('vehicle');

      if (existingByKey) {
        const sameRequest =
          existingByKey.vehicle &&
          existingByKey.vehicle._id.toString() === String(vehicleId) &&
          new Date(existingByKey.pickupDate).getTime() === pickupDate.getTime() &&
          new Date(existingByKey.returnDate).getTime() === returnDate.getTime();

        if (!sameRequest) {
          return res.status(409).json({
            success: false,
            message: 'Idempotency-Key has already been used for different booking parameters',
            code: 'IDEMPOTENCY_MISMATCH',
          });
        }

        return res.status(200).json({
          success: true,
          idempotent: true,
          message: 'Booking retrieved idempotently',
          booking: existingByKey,
        });
      }
    }

    const createdBooking = await runAtomicVehicleOperation(vehicleId, async (session) => {
      // Write-lock the target vehicle inside the transaction so overlapping creates serialize.
      const vehicle = await Vehicle.findByIdAndUpdate(
        vehicleId,
        { $inc: { bookingLockSeq: 1 } },
        { ...(session ? { session } : {}), returnDocument: 'after' }
      );

      if (!vehicle) {
        throw createHttpError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');
      }

      const availability = await checkVehicleAvailability(vehicle, pickupDate, returnDate, {
        session,
      });

      if (!availability.available) {
        const isStatusBlock = availability.conflicts.some(
          (conflict) => conflict.source === 'vehicle_status'
        );
        throw createHttpError(
          isStatusBlock ? 400 : 409,
          availability.reason || 'Vehicle is unavailable for the selected dates',
          isStatusBlock ? 'VEHICLE_UNAVAILABLE' : 'BOOKING_CONFLICT'
        );
      }

      const dynamicPricing = await evaluateDynamicPricing({
        vehicle,
        pickupDate,
        returnDate,
        pickupLocation,
      });
      const baseQuote = calculateBookingQuote({
        vehicle,
        pickupDate,
        returnDate,
        protectionPlan,
        addOns,
        dynamicPricing,
      });
      const discount = await resolveBookingDiscount({
        userId: targetUserId,
        subtotalInr: baseQuote.preDiscountSubtotal,
        totalDays: baseQuote.days,
        vehicleCategory: vehicle.category,
        selectedAddOns: baseQuote.addOnIds,
        campaignCode,
      });
      if (discount.discountSource === 'campaign' && discount.campaignId) {
        const incremented = await Campaign.findOneAndUpdate(
          {
            _id: discount.campaignId,
            isActive: true,
            $expr: { $lt: ['$usedCount', '$maxUses'] },
          },
          { $inc: { usedCount: 1 } },
          { ...(session ? { session } : {}), returnDocument: 'after' }
        );
        if (!incremented) {
          throw createHttpError(409, 'Campaign redemption limit reached', 'CAMPAIGN_EXHAUSTED');
        }
      }
      const quote = calculateBookingQuote({
        vehicle,
        pickupDate,
        returnDate,
        protectionPlan,
        paymentPlan,
        addOns,
        dynamicPricing,
        ...discount,
      });

      const bookingPayload = {
        user: targetUserId,
        vehicle: vehicle._id,
        pickupDate,
        returnDate,
        pickupLocation: String(pickupLocation).trim(),
        dropoffLocation:
          dropoffLocation && String(dropoffLocation).trim()
            ? String(dropoffLocation).trim()
            : String(pickupLocation).trim(),
        totalDays: quote.days,
        totalPrice: quote.rentalTotal,
        currency: 'INR',
        protectionPlan: quote.protectionPlan,
        paymentPlan: quote.paymentPlan,
        balancePaymentStatus:
          quote.paymentPlan === 'deposit_first' && quote.remainingRentalBalanceInr > 0
            ? 'DueAtPickup'
            : 'None',
        addOns: quote.addOnIds,
        priceBreakdown: {
          currency: quote.currency,
          days: quote.days,
          dailyRate: quote.dailyRate,
          baseDailyRate: quote.baseDailyRate,
          dynamicMultiplier: quote.dynamicMultiplier,
          dynamicAdjustmentAmount: quote.dynamicAdjustmentAmount,
          dynamicAdjustments: quote.dynamicAdjustments,
          baseSubtotal: quote.baseSubtotal,
          protectionPlan: quote.protectionPlan,
          protectionDailyRate: quote.protectionDailyRate,
          protectionSubtotal: quote.protectionSubtotal,
          addOns: quote.addOns,
          addonsSubtotal: quote.addonsSubtotal,
          serviceFee: quote.serviceFee,
          discountAmount: quote.discountAmount,
          discountSource: quote.discountSource,
          loyaltyTier: quote.loyaltyTier,
          campaignCode: quote.campaignCode,
          taxRatePercent: quote.taxRatePercent,
          taxAmount: quote.taxAmount,
          securityDeposit: quote.securityDeposit,
          rentalTotal: quote.rentalTotal,
          grandTotalWithDeposit: quote.grandTotalWithDeposit,
          paymentPlan: quote.paymentPlan,
          upfrontPayableInr: quote.upfrontPayableInr,
          remainingRentalBalanceInr: quote.remainingRentalBalanceInr,
          kmPerDay: quote.kmPerDay,
          allowedTotalKm: quote.allowedTotalKm,
          extraKmChargeInr: quote.extraKmChargeInr,
        },
        status: 'Pending',
        paymentStatus: 'Unpaid',
        holdExpiresAt: computeHoldExpiresAt(),
        agreementAcceptedAt: agreementAccepted ? new Date() : null,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      };

      const docs = await Booking.create(
        [bookingPayload],
        session ? { session } : undefined
      );
      if (discount.discountSource === 'loyalty_card' && discount.loyaltyCardId) {
        await reserveLoyaltyCardUsage({
          cardId: discount.loyaltyCardId,
          userId: targetUserId,
          bookingId: docs[0]._id,
          code: discount.campaignCode,
          discountInr: discount.discountAmount,
        });
      }
      return docs[0];
    });

    await createdBooking.populate('vehicle');

    return res.status(201).json({
      success: true,
      message: 'Booking created successfully',
      booking: createdBooking,
    });
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.idempotencyKey) {
      const existing = await Booking.findOne({
        user: req.user._id,
        idempotencyKey: req.get('Idempotency-Key') || req.body?.idempotencyKey,
      }).populate('vehicle');
      if (existing) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          message: 'Booking retrieved idempotently',
          booking: existing,
        });
      }
    }

    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to create booking',
      code: err.code || 'BOOKING_ERROR',
    });
  }
};

// GET /api/bookings/me
const getMyBookings = async (req, res) => {
  try {
    const now = new Date();
    // Expire any stale unpaid holds for this user before listing so UI sees true state.
    await Booking.updateMany(
      {
        user: req.user._id,
        status: 'Pending',
        paymentStatus: 'Unpaid',
        holdExpiresAt: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'Cancelled',
          cancellation: {
            reason: 'Unpaid booking hold expired',
            fee: 0,
            refundPercentage: 100,
            refundAmount: 0,
            actor: null,
            actorRole: 'system',
            cancelledAt: now,
          },
        },
      }
    );

    const filter = { user: req.user._id };
    if (req.query.status && BOOKING_STATUSES.includes(String(req.query.status))) {
      filter.status = String(req.query.status);
    }

    const bookings = await Booking.find(filter)
      .populate('vehicle')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch bookings',
    });
  }
};

// GET /api/bookings/:id
const getBookingById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    if (!isOwnerOrAdmin(booking, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
      });
    }

    return res.status(200).json({
      success: true,
      booking,
      ...(kycWarning ? { kycWarning } : {}),
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: 'Failed to fetch booking',
    });
  }
};

// POST/PATCH /api/bookings/:id/cancel
const cancelBooking = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    if (!isOwnerOrAdmin(booking, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
      });
    }

    assertValidBookingTransition(booking.status, 'Cancelled');

    const cutoffHours = getCancelCutoffHours();
    const hoursUntilPickup = (new Date(booking.pickupDate).getTime() - Date.now()) / (60 * 60 * 1000);
    const isAdmin = req.user.role === 'admin';

    if (!isAdmin) {
      if (booking.status === 'Confirmed' && hoursUntilPickup < cutoffHours) {
        return res.status(400).json({
          success: false,
          message: `Confirmed bookings can only be cancelled at least ${cutoffHours} hours before pickup`,
          code: 'CANCELLATION_CUTOFF_PASSED',
        });
      }
      if (booking.status === 'Pending' && hoursUntilPickup <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot cancel a booking after pickup time has passed',
          code: 'CANCELLATION_CUTOFF_PASSED',
        });
      }
    }

    const beforeCutoff = hoursUntilPickup >= cutoffHours;
    const paidAmount =
      booking.paymentStatus === 'Paid'
        ? booking.priceBreakdown?.grandTotalWithDeposit ?? booking.totalPrice
        : booking.paymentStatus === 'PartiallyPaid'
          ? booking.priceBreakdown?.upfrontPayableInr ?? 0
          : 0;
    const refundPercentage = booking.status === 'Pending' || beforeCutoff ? 100 : 0;
    const refundAmount = Math.round((paidAmount * refundPercentage) / 100);
    const fee = Math.max(0, paidAmount - refundAmount);

    const reasonInput = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const previousStatus = booking.status;

    booking.status = 'Cancelled';
    booking.holdExpiresAt = null;
    booking.cancellation = {
      reason: reasonInput || (isAdmin ? 'Cancelled by administrator' : 'Cancelled by customer'),
      fee,
      refundPercentage,
      refundAmount,
      actor: req.user._id,
      actorRole: req.user.role,
      cancelledAt: new Date(),
    };

    await booking.save();
    await releaseLoyaltyCardUsage({ bookingId: booking._id });

    if (!booking.alerts?.cancellationSentAt) {
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { 'alerts.cancellationSentAt': new Date() } }
      );
      const userDoc = await User.findById(booking.user).select('name email').lean();
      if (userDoc?.email) {
        sendBookingCancellationEmail({
          to: userDoc.email,
          name: userDoc.name,
          bookingId: booking._id,
          vehicleName: booking.vehicle?.name,
          reason: booking.cancellation?.reason,
          refundAmount: booking.cancellation?.refundAmount || 0,
        }).catch(() => {});
      }
    }

    if (isAdmin) {
      await recordAuditLog({
        req,
        action: 'BOOKING_CANCELLED',
        entityType: 'Booking',
        entityId: booking._id.toString(),
        before: { status: previousStatus },
        after: {
          status: booking.status,
          cancellation: booking.cancellation,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Booking cancelled successfully',
      booking,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to cancel booking',
      code: err.code || 'CANCEL_ERROR',
    });
  }
};

// POST/PATCH /api/bookings/:id/extend
const extendBooking = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const { newReturnDate, extraDays } = req.body || {};
    const existing = await Booking.findById(req.params.id);

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    if (!isOwnerOrAdmin(existing, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
      });
    }

    if (existing.status === 'Cancelled' || existing.status === 'Completed') {
      return res.status(400).json({
        success: false,
        message: `Cannot extend a ${existing.status.toLowerCase()} booking`,
        code: 'INVALID_STATUS_TRANSITION',
      });
    }

    if (
      existing.status === 'Pending' &&
      existing.holdExpiresAt &&
      new Date(existing.holdExpiresAt) <= new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: 'This pending booking hold has expired',
        code: 'HOLD_EXPIRED',
      });
    }

    const currentReturn = new Date(existing.returnDate);
    let updatedReturn;

    if (newReturnDate !== undefined && newReturnDate !== null && newReturnDate !== '') {
      updatedReturn = parseUtcDate(newReturnDate, 'newReturnDate').date;
      if (updatedReturn <= currentReturn) {
        return res.status(400).json({
          success: false,
          message: 'New return date must be later than the current return date',
          code: 'INVALID_DATE_RANGE',
        });
      }
    } else if (extraDays !== undefined && Number.isInteger(Number(extraDays)) && Number(extraDays) > 0) {
      updatedReturn = new Date(currentReturn.getTime() + Number(extraDays) * DAY_MS);
    } else {
      return res.status(400).json({
        success: false,
        message: 'Provide either newReturnDate or a positive integer extraDays',
        code: 'VALIDATION_ERROR',
      });
    }

    const totalDays = Math.max(
      1,
      Math.ceil((updatedReturn.getTime() - new Date(existing.pickupDate).getTime()) / DAY_MS)
    );
    const maxDays = getMaxBookingDays();
    if (totalDays > maxDays) {
      return res.status(400).json({
        success: false,
        message: `Extended rental duration exceeds maximum of ${maxDays} days`,
        code: 'MAX_DURATION_EXCEEDED',
      });
    }

    const updatedBooking = await runAtomicVehicleOperation(existing.vehicle, async (session) => {
      const vehicle = await Vehicle.findByIdAndUpdate(
        existing.vehicle,
        { $inc: { bookingLockSeq: 1 } },
        { ...(session ? { session } : {}), returnDocument: 'after' }
      );
      if (!vehicle) {
        throw createHttpError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');
      }

      const bookingQuery = Booking.findById(existing._id);
      if (session) bookingQuery.session(session);
      const booking = await bookingQuery;
      if (!booking) {
        throw createHttpError(404, 'Booking not found', 'BOOKING_NOT_FOUND');
      }

      const availability = await checkVehicleAvailability(
        vehicle,
        booking.pickupDate,
        updatedReturn,
        { excludeBookingId: booking._id, session }
      );
      if (!availability.available) {
        throw createHttpError(
          409,
          availability.reason || 'Vehicle is unavailable for the extended dates',
          'BOOKING_CONFLICT'
        );
      }

      const quote = calculateBookingQuote({
        vehicle,
        pickupDate: booking.pickupDate,
        returnDate: updatedReturn,
        protectionPlan: booking.protectionPlan,
        addOns: booking.addOns,
        dailyRateOverride: booking.priceBreakdown?.dailyRate ?? vehicle.pricePerDay,
      });

      booking.returnDate = updatedReturn;
      booking.totalDays = quote.days;
      booking.totalPrice = quote.rentalTotal;
      booking.priceBreakdown = {
        currency: quote.currency,
        days: quote.days,
        dailyRate: quote.dailyRate,
        baseSubtotal: quote.baseSubtotal,
        protectionPlan: quote.protectionPlan,
        protectionDailyRate: quote.protectionDailyRate,
        protectionSubtotal: quote.protectionSubtotal,
        addOns: quote.addOns,
        addonsSubtotal: quote.addonsSubtotal,
        serviceFee: quote.serviceFee,
        discountAmount: quote.discountAmount,
        taxRatePercent: quote.taxRatePercent,
        taxAmount: quote.taxAmount,
        securityDeposit: quote.securityDeposit,
        rentalTotal: quote.rentalTotal,
        grandTotalWithDeposit: quote.grandTotalWithDeposit,
      };
      if (booking.status === 'Pending') {
        booking.holdExpiresAt = computeHoldExpiresAt();
      }

      await booking.save(session ? { session } : undefined);
      return booking;
    });

    await updatedBooking.populate('vehicle');

    return res.status(200).json({
      success: true,
      message: 'Booking extended successfully',
      booking: updatedBooking,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to extend booking',
      code: err.code || 'EXTEND_ERROR',
    });
  }
};

// PATCH /api/bookings/:id/status (Admin state transitions)
const updateBookingStatus = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const { status, reason } = req.body || {};
    if (!status || !BOOKING_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `status must be one of: ${BOOKING_STATUSES.join(', ')}`,
      });
    }

    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    assertValidBookingTransition(booking.status, status);

    let kycWarning = null;
    if (status === 'Active') {
      if (
        booking.balancePaymentStatus === 'DueAtPickup' &&
        Number(booking.priceBreakdown?.remainingRentalBalanceInr || 0) > 0
      ) {
        return res.status(400).json({
          success: false,
          code: 'PICKUP_BALANCE_DUE',
          message:
            'Remaining rental balance must be paid online or collected at the hub before vehicle handover.',
        });
      }
      const dlCheck = await checkDriverLicenseEligibility(booking.user, booking.returnDate);
      if (!dlCheck.eligible) {
        if (String(process.env.REQUIRE_VERIFIED_DL_AT_PICKUP || '').toLowerCase() === 'true') {
          return res.status(400).json({
            success: false,
            message: dlCheck.reason,
            code: dlCheck.code || 'KYC_DL_REQUIRED',
          });
        }
        kycWarning = dlCheck.reason;
      }
    }

    const previousStatus = booking.status;
    booking.status = status;
    if (status === 'Confirmed') {
      booking.holdExpiresAt = null;
    } else if (status === 'Cancelled') {
      booking.holdExpiresAt = null;
      booking.cancellation = {
        reason: (typeof reason === 'string' && reason.trim()) || 'Cancelled by administrator',
        fee: 0,
        refundPercentage: 100,
        refundAmount: booking.paymentStatus === 'Paid' ? booking.totalPrice : 0,
        actor: req.user._id,
        actorRole: 'admin',
        cancelledAt: new Date(),
      };
    }

    await booking.save();
    if (status === 'Cancelled') {
      await releaseLoyaltyCardUsage({ bookingId: booking._id });
      if (!booking.alerts?.cancellationSentAt) {
        await Booking.updateOne(
          { _id: booking._id },
          { $set: { 'alerts.cancellationSentAt': new Date() } }
        );
        const userDoc = await User.findById(booking.user).select('name email').lean();
        if (userDoc?.email) {
          sendBookingCancellationEmail({
            to: userDoc.email,
            name: userDoc.name,
            bookingId: booking._id,
            vehicleName: booking.vehicle?.name,
            reason: booking.cancellation?.reason,
            refundAmount: booking.cancellation?.refundAmount || 0,
          }).catch(() => {});
        }
      }
    }

    await recordAuditLog({
      req,
      action: 'BOOKING_STATUS_UPDATED',
      entityType: 'Booking',
      entityId: booking._id.toString(),
      before: { status: previousStatus },
      after: {
        status: booking.status,
        cancellation: booking.cancellation || null,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Booking status updated',
      booking,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to update booking status',
      code: err.code || 'STATUS_ERROR',
    });
  }
};

// GET /api/bookings/:id/agreement — owner-or-admin per-booking rental agreement
const getBookingAgreement = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }
    const booking = await Booking.findById(req.params.id)
      .populate('vehicle')
      .populate('user', 'name email phone');

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    if (!isOwnerOrAdmin(booking, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
      });
    }

    if (String(req.query.format || '').toLowerCase() === 'html') {
      const html = renderRentalAgreementHtml(booking, booking.user);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="autosphere-agreement-${booking._id.toString().slice(-6)}.html"`
      );
      return res.status(200).send(html);
    }

    return res.status(200).json({
      success: true,
      agreement: {
        bookingId: booking._id,
        policyVersion: POLICY_VERSION,
        entity: getOperatingEntity(),
        renter: booking.user,
        vehicle: booking.vehicle,
        pickupDate: booking.pickupDate,
        returnDate: booking.returnDate,
        pickupLocation: booking.pickupLocation,
        dropoffLocation: booking.dropoffLocation,
        protectionPlan: booking.protectionPlan,
        priceBreakdown: booking.priceBreakdown,
        totalPrice: booking.totalPrice,
        agreementAcceptedAt: booking.agreementAcceptedAt,
      },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load rental agreement',
    });
  }
};

// GET /api/bookings/:id/telemetry (Customer GPS & Hub View)
const getBookingTelemetry = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('vehicle', 'name brand model registrationNumber location')
      .lean();
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (req.user.role !== 'admin' && String(booking.user) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you do not own this booking' });
    }

    const [pickupHub, dropoffHub] = await Promise.all([
      Hub.findOne({ name: booking.pickupLocation }).select('name city state address lat lng').lean(),
      Hub.findOne({ name: booking.dropoffLocation }).select('name city state address lat lng').lean(),
    ]);

    let latestTelemetry = null;
    if (booking.status === 'Active' && booking.vehicle?._id) {
      latestTelemetry = await VehicleTelemetry.findOne({ vehicle: booking.vehicle._id })
        .sort({ recordedAt: -1 })
        .select('lat lng odometerKm fuelOrBatteryPercent speedKmh recordedAt')
        .lean();
    }

    return res.status(200).json({
      success: true,
      bookingStatus: booking.status,
      pickupHub: pickupHub || { name: booking.pickupLocation },
      dropoffHub: dropoffHub || { name: booking.dropoffLocation },
      liveTelemetryAvailable: Boolean(latestTelemetry),
      telemetry: latestTelemetry,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load trip GPS & hub info' });
  }
};

module.exports = {
  getBookingQuote,
  getBookingByIdQuote,
  createBooking,
  getMyBookings,
  getBookingById,
  getBookingAgreement,
  getBookingTelemetry,
  cancelBooking,
  extendBooking,
  updateBookingStatus,
};
