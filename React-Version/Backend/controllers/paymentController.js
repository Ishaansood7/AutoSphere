const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const { checkVehicleAvailability } = require('../services/availabilityService');
const {
  assertGatewayConfigured,
  assertWebhookConfigured,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  fetchRazorpayPayment,
  fetchRazorpayOrderPayments,
  refundRazorpayPayment,
} = require('../services/razorpayService');
const {
  issueInvoiceForPayment,
  renderInvoiceHtml,
} = require('../services/invoiceService');
const { recordAuditLog } = require('../services/auditService');
const { notifyOperationalAlert } = require('../services/observabilityService');
const { markLoyaltyCardRedeemed } = require('../services/loyaltyService');
const { initiateDepositRefundForBooking } = require('../services/depositSettlementService');
const { sendBookingConfirmationEmail } = require('../services/emailService');

const TAMPER_FIELDS = ['amount', 'amountPaise', 'paymentStatus', 'status'];

function hasTamperedFields(body = {}) {
  for (const field of TAMPER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      return `Field "${field}" cannot be set by the client`;
    }
  }
  if (
    Object.prototype.hasOwnProperty.call(body, 'currency') &&
    body.currency !== undefined &&
    String(body.currency).toUpperCase() !== 'INR'
  ) {
    return 'Only INR currency is supported';
  }
  return null;
}

function isOwnerOrAdmin(docUserId, reqUser) {
  if (!reqUser) return false;
  if (reqUser.role === 'admin') return true;
  const ownerId = docUserId && docUserId._id ? docUserId._id : docUserId;
  return ownerId && ownerId.toString() === reqUser._id.toString();
}

async function attemptAutoRefundForLateCapture({ payment, booking, reason }) {
  if (!payment?.paymentId || payment.status === 'Refunded') {
    await notifyOperationalAlert('payment.late_capture_cancelled_booking', {
      bookingId: booking?._id?.toString(),
      paymentId: payment?._id?.toString(),
    });
    const conflictErr = new Error(
      'Payment was captured after your booking hold expired or was cancelled. Support will process a full refund.'
    );
    conflictErr.statusCode = 409;
    conflictErr.code = 'HOLD_EXPIRED_CONFLICT';
    throw conflictErr;
  }

  try {
    const rzpRefund = await refundRazorpayPayment({
      paymentId: payment.paymentId,
      amountPaise: payment.amountPaise,
      notes: {
        reason,
        bookingId: booking?._id?.toString() || '',
        autoRefund: 'true',
      },
    });
    const now = new Date();
    const prev = payment.status;
    payment.refunds.push({
      refundId: rzpRefund.id,
      amount: payment.amount,
      amountPaise: payment.amountPaise,
      reason,
      status: rzpRefund.status === 'pending' ? 'Pending' : 'Processed',
      processedAt: now,
    });
    payment.refundedAmount = payment.amount;
    payment.status = 'Refunded';
    payment.statusHistory.push({
      from: prev,
      to: 'Refunded',
      source: 'system:auto_refund_late_capture',
      note: reason,
      at: now,
    });
    await payment.save();

    if (booking) {
      booking.paymentStatus = 'Refunded';
      booking.depositStatus = 'Released';
      await booking.save();
    }

    const err = new Error(
      'Your booking hold expired before payment completed. A full automatic refund has been initiated.'
    );
    err.statusCode = 409;
    err.code = 'HOLD_EXPIRED_AUTO_REFUNDED';
    throw err;
  } catch (err) {
    if (err.code === 'HOLD_EXPIRED_AUTO_REFUNDED') throw err;
    await notifyOperationalAlert('payment.late_capture_auto_refund_failed', {
      bookingId: booking?._id?.toString(),
      paymentId: payment._id.toString(),
      message: err.message,
    });
    const conflictErr = new Error(
      'Payment was captured after your booking hold expired or was cancelled. Support will process a full refund.'
    );
    conflictErr.statusCode = 409;
    conflictErr.code = 'HOLD_EXPIRED_CONFLICT';
    throw conflictErr;
  }
}

async function synchronizePaymentCapture({ payment, booking, paymentId, method, source, eventId = null }) {
  const now = new Date();
  const prevStatus = payment.status;

  if (eventId && !payment.rawEventIds.includes(eventId)) {
    payment.rawEventIds.push(eventId);
  }

  // Monotonic progression: never downgrade Captured, PartiallyRefunded, or Refunded.
  if (['Created', 'Authorized', 'Failed'].includes(payment.status)) {
    if (paymentId) {
      payment.paymentId = paymentId;
    }
    if (method) {
      payment.method = method;
    }
    payment.status = 'Captured';
    payment.verifiedAt = payment.verifiedAt || now;
    payment.capturedAt = payment.capturedAt || now;
    payment.failureReason = '';
    payment.statusHistory.push({
      from: prevStatus,
      to: 'Captured',
      source,
      note: 'Payment captured and verified',
      at: now,
    });
  } else if (paymentId && !payment.paymentId) {
    payment.paymentId = paymentId;
  }

  await payment.save();

  if (booking) {
    if (payment.purpose === 'pickup_balance') {
      booking.balancePaymentStatus = 'PaidOnline';
      booking.balanceCollectedAt = now;
      booking.balanceCollectionMethod = payment.method || 'razorpay';
      booking.paymentStatus = 'Paid';
      if (booking.status === 'Pending') {
        booking.status = 'Confirmed';
        booking.holdExpiresAt = null;
      }
      await booking.save();
    } else if (payment.purpose === 'settlement_due') {
      if (booking.settlement) {
        booking.settlement.settlementPaymentStatus = 'Paid';
        booking.settlement.depositDeducted = 0;
        if (booking.settlement.inspectionPassed) {
          booking.settlement.depositRefundStatus = 'ReadyToRefund';
          booking.settlement.depositRefunded = booking.settlement.depositHeld || 0;
        }
        await booking.save();
        if (booking.settlement.inspectionPassed && (booking.settlement.depositHeld || 0) > 0) {
          await initiateDepositRefundForBooking({
            booking,
            actorId: booking.user,
            reason: 'Security deposit released after customer paid return settlement charges',
          });
        }
      }
    } else {
      if (booking.status === 'Cancelled') {
        await attemptAutoRefundForLateCapture({
          payment,
          booking,
          reason: 'Late capture after hold expiry or cancellation',
        });
      }

      if (booking.status === 'Pending') {
        const holdExpired = booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now;
        if (holdExpired) {
          const vehicle = await Vehicle.findById(booking.vehicle._id || booking.vehicle);
          const availability = await checkVehicleAvailability(
            vehicle,
            booking.pickupDate,
            booking.returnDate,
            { excludeBookingId: booking._id }
          );
          if (!availability.available) {
            await attemptAutoRefundForLateCapture({
              payment,
              booking,
              reason: 'Late capture after hold expiry with date conflict',
            });
          }
        }
        booking.status = 'Confirmed';
        booking.holdExpiresAt = null;
        if ((booking.priceBreakdown?.securityDeposit ?? 0) > 0 && booking.depositStatus === 'Uncollected') {
          booking.depositStatus = 'Held';
        }
      }

      if (booking.paymentStatus !== 'Refunded') {
        booking.paymentStatus =
          booking.paymentPlan === 'deposit_first' &&
          booking.balancePaymentStatus === 'DueAtPickup' &&
          Number(booking.priceBreakdown?.remainingRentalBalanceInr || 0) > 0
            ? 'PartiallyPaid'
            : 'Paid';
      }
      const shouldSendConfirmation =
        booking.status === 'Confirmed' && !booking.alerts?.confirmationSentAt;
      if (shouldSendConfirmation) {
        booking.alerts = { ...(booking.alerts || {}), confirmationSentAt: new Date() };
      }
      await booking.save();
      await markLoyaltyCardRedeemed({ bookingId: booking._id });

      if (shouldSendConfirmation) {
        const populatedBooking = booking.populated('vehicle')
          ? booking
          : await booking.populate('vehicle');
        const userDoc = await User.findById(booking.user).select('name email').lean();
        if (userDoc?.email) {
          sendBookingConfirmationEmail({
            to: userDoc.email,
            name: userDoc.name,
            bookingId: booking._id,
            vehicleName: populatedBooking.vehicle?.name,
            pickupDate: booking.pickupDate,
            returnDate: booking.returnDate,
            pickupLocation: booking.pickupLocation,
            dropoffLocation: booking.dropoffLocation,
            rentalTotal: booking.priceBreakdown?.rentalTotal ?? booking.totalPrice,
            securityDeposit: booking.priceBreakdown?.securityDeposit ?? 0,
            allowedTotalKm: booking.priceBreakdown?.allowedTotalKm ?? booking.totalDays * 250,
            extraKmChargeInr: booking.priceBreakdown?.extraKmChargeInr ?? 12,
          }).catch(() => {});
        }
      }
    }
  }

  let invoice = null;
  if (booking && ['Captured', 'PartiallyRefunded', 'Refunded'].includes(payment.status)) {
    const populatedBooking = booking.populated('vehicle')
      ? booking
      : await booking.populate('vehicle');
    const userDoc = await User.findById(booking.user);
    invoice = await issueInvoiceForPayment({
      booking: populatedBooking,
      payment,
      user: userDoc,
    });
  }

  return { payment, booking, invoice };
}

// POST /api/payments/order
const createPaymentOrder = async (req, res) => {
  try {
    const body = req.body || {};
    const tamperMsg = hasTamperedFields(body);
    if (tamperMsg) {
      return res.status(400).json({
        success: false,
        message: tamperMsg,
        code: 'AMOUNT_TAMPERING_REJECTED',
      });
    }

    const { bookingId } = body;
    if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid bookingId is required',
        code: 'INVALID_BOOKING_ID',
      });
    }

    const booking = await Booking.findById(bookingId).populate('vehicle');
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND',
      });
    }

    if (!isOwnerOrAdmin(booking.user, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
        code: 'FORBIDDEN',
      });
    }

    const purpose =
      body.purpose === 'settlement_due'
        ? 'settlement_due'
        : body.purpose === 'pickup_balance'
          ? 'pickup_balance'
          : 'booking';
    const now = new Date();
    let authoritativeAmount = 0;

    if (purpose === 'pickup_balance') {
      const remaining = Math.round(Number(booking.priceBreakdown?.remainingRentalBalanceInr || 0));
      if (booking.balancePaymentStatus !== 'DueAtPickup' || remaining <= 0) {
        return res.status(400).json({
          success: false,
          message: 'No pickup balance due for this booking',
          code: 'NO_PICKUP_BALANCE_DUE',
        });
      }
      authoritativeAmount = remaining;
    } else if (purpose === 'settlement_due') {
      if (
        !booking.settlement ||
        booking.settlement.settlementPaymentStatus !== 'Pending' ||
        Number(booking.settlement.totalPendingCharges || 0) <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'No pending post-trip settlement charges due for this booking',
          code: 'NO_PENDING_SETTLEMENT',
        });
      }
      authoritativeAmount = Math.round(Number(booking.settlement.totalPendingCharges));
    } else {
      if (booking.status === 'Cancelled' || booking.status === 'Completed') {
        return res.status(400).json({
          success: false,
          message: `Cannot pay for a ${booking.status.toLowerCase()} booking`,
          code: 'INVALID_BOOKING_STATUS',
        });
      }

      if (booking.paymentStatus === 'Paid' || booking.paymentStatus === 'Refunded') {
        return res.status(400).json({
          success: false,
          message: `Booking is already ${booking.paymentStatus.toLowerCase()}`,
          code: 'ALREADY_PAID',
        });
      }

      if (booking.status === 'Pending' && booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now) {
        return res.status(400).json({
          success: false,
          message: 'This booking hold has expired. Please create a fresh reservation.',
          code: 'HOLD_EXPIRED',
        });
      }

      authoritativeAmount = Math.round(
        Number(
          booking.priceBreakdown?.upfrontPayableInr ??
            booking.priceBreakdown?.grandTotalWithDeposit ??
            (Number(booking.priceBreakdown?.rentalTotal ?? booking.totalPrice) +
              Number(booking.priceBreakdown?.securityDeposit ?? 0))
        )
      );
    }

    // Ensure gateway test-mode keys are configured before contacting Razorpay.
    const creds = assertGatewayConfigured();

    const rawIdempotencyKey =
      req.get('Idempotency-Key') || req.get('X-Idempotency-Key') || body.idempotencyKey;
    const idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim()
        ? rawIdempotencyKey.trim().slice(0, 128)
        : undefined;

    if (idempotencyKey) {
      const existingByKey = await Payment.findOne({
        booking: booking._id,
        idempotencyKey,
      });
      if (existingByKey) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          keyId: creds.keyId,
          order: {
            id: existingByKey.orderId,
            amount: existingByKey.amount,
            amountPaise: existingByKey.amountPaise,
            currency: existingByKey.currency,
          },
          payment: existingByKey.toSafeJSON(),
          prefill: {
            name: req.user.name,
            email: req.user.email,
            contact: req.user.phone,
          },
        });
      }
    }

    const amountPaise = Math.round(authoritativeAmount * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return res.status(400).json({
        success: false,
        message: 'Booking amount must be at least ₹1',
        code: 'INVALID_AMOUNT',
      });
    }

    // Reuse an existing Created order for the same booking, purpose, and amount if still unpaid.
    const openOrder = await Payment.findOne({
      booking: booking._id,
      purpose,
      status: 'Created',
      amountPaise,
    }).sort({ createdAt: -1 });

    if (openOrder) {
      return res.status(200).json({
        success: true,
        keyId: creds.keyId,
        order: {
          id: openOrder.orderId,
          amount: openOrder.amount,
          amountPaise: openOrder.amountPaise,
          currency: openOrder.currency,
        },
        payment: openOrder.toSafeJSON(),
        prefill: {
          name: req.user.name,
          email: req.user.email,
          contact: req.user.phone,
        },
      });
    }

    const { order, keyId, mode } = await createRazorpayOrder({
      amountPaise,
      currency: 'INR',
      receipt: `as_${booking._id.toString().slice(-12)}`,
      notes: {
        bookingId: booking._id.toString(),
        userId: booking.user.toString(),
      },
    });

    const payment = await Payment.create({
      booking: booking._id,
      user: booking.user,
      purpose,
      provider: 'razorpay',
      mode,
      orderId: order.id,
      amount: authoritativeAmount,
      amountPaise,
      currency: 'INR',
      status: 'Created',
      ...(idempotencyKey ? { idempotencyKey } : {}),
      statusHistory: [
        {
          from: null,
          to: 'Created',
          source: 'api:order',
          note: 'Razorpay order created',
          at: new Date(),
        },
      ],
    });

    return res.status(201).json({
      success: true,
      keyId,
      order: {
        id: payment.orderId,
        amount: payment.amount,
        amountPaise: payment.amountPaise,
        currency: payment.currency,
      },
      payment: payment.toSafeJSON(),
      prefill: {
        name: req.user.name,
        email: req.user.email,
        contact: req.user.phone,
      },
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to create payment order',
      code: err.code || 'PAYMENT_ORDER_ERROR',
    });
  }
};

// POST /api/payments/verify
const verifyPayment = async (req, res) => {
  try {
    const body = req.body || {};
    const tamperMsg = hasTamperedFields(body);
    if (tamperMsg) {
      return res.status(400).json({
        success: false,
        message: tamperMsg,
        code: 'AMOUNT_TAMPERING_REJECTED',
      });
    }

    const {
      bookingId,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = body;

    if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid bookingId is required',
        code: 'INVALID_BOOKING_ID',
      });
    }

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({
        success: false,
        message: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required',
        code: 'VALIDATION_ERROR',
      });
    }

    const booking = await Booking.findById(bookingId).populate('vehicle');
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND',
      });
    }

    if (!isOwnerOrAdmin(booking.user, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this booking',
        code: 'FORBIDDEN',
      });
    }

    const payment = await Payment.findOne({ orderId: String(orderId).trim(), booking: booking._id });
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment order not found for this booking',
        code: 'PAYMENT_NOT_FOUND',
      });
    }

    // Verify gateway signature before doing any state updates.
    const validSig = verifyCheckoutSignature({
      orderId: payment.orderId,
      paymentId: String(paymentId).trim(),
      signature: String(signature).trim(),
    });

    if (!validSig) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Razorpay payment signature',
        code: 'INVALID_SIGNATURE',
      });
    }

    // Idempotent shortcut if already captured (e.g. webhook beat client verify).
    if (payment.status === 'Captured' && booking.paymentStatus === 'Paid') {
      const invoice = await Invoice.findOne({ booking: booking._id });
      return res.status(200).json({
        success: true,
        idempotent: true,
        message: 'Payment already verified',
        payment: payment.toSafeJSON(),
        booking,
        invoice,
      });
    }

    let method = payment.method || '';
    try {
      const rzpPayment = await fetchRazorpayPayment(String(paymentId).trim());
      if (rzpPayment) {
        if (rzpPayment.order_id && rzpPayment.order_id !== payment.orderId) {
          return res.status(400).json({
            success: false,
            message: 'Gateway payment order mismatch',
            code: 'ORDER_MISMATCH',
          });
        }
        if (rzpPayment.currency && rzpPayment.currency !== 'INR') {
          return res.status(400).json({
            success: false,
            message: 'Gateway currency mismatch',
            code: 'CURRENCY_MISMATCH',
          });
        }
        if (
          rzpPayment.amount !== undefined &&
          Number(rzpPayment.amount) !== Number(payment.amountPaise)
        ) {
          return res.status(400).json({
            success: false,
            message: 'Gateway amount mismatch',
            code: 'AMOUNT_MISMATCH',
          });
        }
        if (rzpPayment.status === 'failed') {
          payment.status = 'Failed';
          payment.failureReason = rzpPayment.error_description || 'Payment failed at gateway';
          await payment.save();
          return res.status(400).json({
            success: false,
            message: payment.failureReason,
            code: 'PAYMENT_FAILED',
          });
        }
        method = rzpPayment.method || method;
      }
    } catch (fetchErr) {
      // Signature already verified against key secret; propagate only explicit mismatch errors.
      if (fetchErr.statusCode && fetchErr.statusCode < 500) {
        throw fetchErr;
      }
    }

    const synced = await synchronizePaymentCapture({
      payment,
      booking,
      paymentId: String(paymentId).trim(),
      method,
      source: 'api:verify',
    });

    return res.status(200).json({
      success: true,
      message: 'Payment verified and booking confirmed',
      payment: synced.payment.toSafeJSON(),
      booking: synced.booking,
      invoice: synced.invoice,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Payment verification failed',
      code: err.code || 'PAYMENT_VERIFY_ERROR',
    });
  }
};

// POST /api/payments/webhook (raw body preserved)
const handleWebhook = async (req, res) => {
  try {
    assertWebhookConfigured();

    const signature = req.get('x-razorpay-signature');
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');

    const validSignature = verifyWebhookSignature({
      rawBodyBuffer: rawBody,
      signature,
    });

    if (!validSignature) {
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook signature',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook JSON payload',
        code: 'INVALID_JSON',
      });
    }

    const eventName = String(payload?.event || '');
    const paymentEntity = payload?.payload?.payment?.entity || null;
    const orderEntity = payload?.payload?.order?.entity || null;
    const refundEntity = payload?.payload?.refund?.entity || null;

    const orderId = paymentEntity?.order_id || orderEntity?.id || null;
    const rzpPaymentId = paymentEntity?.id || refundEntity?.payment_id || null;

    const eventId =
      req.get('x-razorpay-event-id') ||
      crypto.createHash('sha256').update(rawBody).digest('hex');

    const baseQuery = orderId
      ? { orderId }
      : rzpPaymentId
        ? { paymentId: rzpPaymentId }
        : null;

    if (!baseQuery) {
      return res.status(200).json({ success: true, ignored: true });
    }

    // Atomically claim this eventId so parallel webhook deliveries cannot race.
    const payment = await Payment.findOneAndUpdate(
      { ...baseQuery, rawEventIds: { $ne: eventId } },
      { $addToSet: { rawEventIds: eventId } },
      { new: true }
    );

    if (!payment) {
      const existing = await Payment.findOne(baseQuery).select('status');
      if (!existing) {
        return res.status(200).json({ success: true, ignored: true });
      }
      return res.status(200).json({
        success: true,
        duplicate: true,
        paymentStatus: existing.status,
      });
    }

    const booking = await Booking.findById(payment.booking).populate('vehicle');

    if (eventName === 'payment.authorized') {
      if (payment.status === 'Created') {
        const prev = payment.status;
        payment.status = 'Authorized';
        if (rzpPaymentId) payment.paymentId = rzpPaymentId;
        if (paymentEntity?.method) payment.method = paymentEntity.method;
        payment.statusHistory.push({
          from: prev,
          to: 'Authorized',
          source: 'webhook:payment.authorized',
          note: 'Payment authorized via webhook',
          at: new Date(),
        });
      }
      await payment.save();
    } else if (eventName === 'payment.captured' || eventName === 'order.paid') {
      const expectedPaise = payment.amountPaise;
      const receivedPaise = paymentEntity?.amount ?? orderEntity?.amount;
      if (receivedPaise !== undefined && Number(receivedPaise) !== Number(expectedPaise)) {
        payment.failureReason = `Webhook amount mismatch: expected ${expectedPaise}, got ${receivedPaise}`;
        await payment.save();
        return res.status(200).json({ success: true, ignored: true, reason: 'amount_mismatch' });
      }

      await synchronizePaymentCapture({
        payment,
        booking,
        paymentId: rzpPaymentId,
        method: paymentEntity?.method || '',
        source: `webhook:${eventName}`,
        eventId,
      });
    } else if (eventName === 'payment.failed') {
      // Out-of-order safety: never downgrade Captured or Refunded payments.
      if (['Created', 'Authorized'].includes(payment.status)) {
        const prev = payment.status;
        payment.status = 'Failed';
        payment.failureReason =
          paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed';
        payment.statusHistory.push({
          from: prev,
          to: 'Failed',
          source: 'webhook:payment.failed',
          note: payment.failureReason,
          at: new Date(),
        });
      }
      await payment.save();
    } else if (eventName === 'refund.processed' || eventName === 'refund.created') {
      const rzpRefundId = refundEntity?.id;
      const refundPaise = Number(refundEntity?.amount || 0);
      if (rzpRefundId && refundPaise > 0) {
        const alreadyLogged = payment.refunds.some((r) => r.refundId === rzpRefundId);
        if (!alreadyLogged) {
          const refundInr = Math.round(refundPaise / 100);
          payment.refunds.push({
            refundId: rzpRefundId,
            amount: refundInr,
            amountPaise: refundPaise,
            reason: refundEntity?.notes?.reason || 'Gateway refund webhook',
            status: 'Processed',
            createdAt: new Date(),
          });
          payment.refundedAmount = Math.min(
            payment.amount,
            (payment.refundedAmount || 0) + refundInr
          );
          const prev = payment.status;
          payment.status =
            payment.refundedAmount >= payment.amount ? 'Refunded' : 'PartiallyRefunded';
          payment.statusHistory.push({
            from: prev,
            to: payment.status,
            source: `webhook:${eventName}`,
            note: `Refund ${rzpRefundId} processed`,
            at: new Date(),
          });
        }
      }
      await payment.save();

      if (booking && payment.status === 'Refunded') {
        booking.paymentStatus = 'Refunded';
        if (booking.status === 'Pending' || booking.status === 'Confirmed') {
          booking.status = 'Cancelled';
          booking.holdExpiresAt = null;
        }
        await booking.save();
      }
      await Invoice.updateOne(
        { payment: payment._id },
        {
          $set: {
            status: payment.status === 'Refunded' ? 'Refunded' : 'PartiallyRefunded',
          },
        }
      );
    } else {
      await payment.save();
    }

    return res.status(200).json({
      success: true,
      event: eventName,
      paymentStatus: payment.status,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Webhook processing error',
      code: err.code || 'WEBHOOK_ERROR',
    });
  }
};

// POST /api/payments/:id/refund (Admin only)
const refundPayment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment ID',
        code: 'INVALID_PAYMENT_ID',
      });
    }

    const payment = await Payment.findById(req.params.id);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found',
        code: 'PAYMENT_NOT_FOUND',
      });
    }

    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Refund reason must be at least 3 characters',
        code: 'VALIDATION_ERROR',
      });
    }

    const rawIdempotencyKey =
      req.get('Idempotency-Key') || req.get('X-Idempotency-Key') || req.body?.idempotencyKey;
    const idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim()
        ? rawIdempotencyKey.trim().slice(0, 128)
        : '';

    if (idempotencyKey) {
      const existingRefund = payment.refunds.find((r) => r.idempotencyKey === idempotencyKey);
      if (existingRefund) {
        const booking = await Booking.findById(payment.booking).populate('vehicle');
        return res.status(200).json({
          success: true,
          idempotent: true,
          message: 'Refund already processed',
          refund: existingRefund,
          payment: payment.toSafeJSON(),
          booking,
        });
      }
    }

    if (!['Captured', 'PartiallyRefunded'].includes(payment.status) || !payment.paymentId) {
      return res.status(400).json({
        success: false,
        message: `Cannot refund payment in "${payment.status}" state`,
        code: 'INVALID_PAYMENT_STATE',
      });
    }

    const remainingInr = Math.max(0, payment.amount - (payment.refundedAmount || 0));
    if (remainingInr <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment is already fully refunded',
        code: 'ALREADY_REFUNDED',
      });
    }

    const requestedAmount = req.body?.amount;
    const refundAmountInr =
      requestedAmount !== undefined && requestedAmount !== null && requestedAmount !== ''
        ? Number(requestedAmount)
        : remainingInr;

    if (!Number.isFinite(refundAmountInr) || refundAmountInr <= 0 || refundAmountInr > remainingInr) {
      return res.status(400).json({
        success: false,
        message: `Refund amount must be between ₹1 and ₹${remainingInr}`,
        code: 'INVALID_REFUND_AMOUNT',
      });
    }

    const refundAmountPaise = Math.round(refundAmountInr * 100);
    const gatewayRefund = await refundRazorpayPayment({
      paymentId: payment.paymentId,
      amountPaise: refundAmountPaise,
      notes: {
        reason,
        bookingId: payment.booking.toString(),
      },
    });

    const refundRecord = {
      refundId: gatewayRefund.id,
      idempotencyKey,
      amount: refundAmountInr,
      amountPaise: refundAmountPaise,
      reason,
      status: 'Processed',
      actor: req.user._id,
      createdAt: new Date(),
    };

    const prevStatus = payment.status;
    const prevRefundedAmount = payment.refundedAmount || 0;
    payment.refunds.push(refundRecord);
    payment.refundedAmount = Math.min(payment.amount, prevRefundedAmount + refundAmountInr);
    payment.status =
      payment.refundedAmount >= payment.amount ? 'Refunded' : 'PartiallyRefunded';
    payment.statusHistory.push({
      from: prevStatus,
      to: payment.status,
      source: 'api:refund',
      note: reason,
      at: new Date(),
    });
    await payment.save();

    const booking = await Booking.findById(payment.booking).populate('vehicle');
    if (booking && payment.status === 'Refunded') {
      booking.paymentStatus = 'Refunded';
      if (booking.status === 'Pending' || booking.status === 'Confirmed') {
        booking.status = 'Cancelled';
        booking.holdExpiresAt = null;
        booking.cancellation = {
          reason: `Refunded: ${reason}`,
          fee: 0,
          refundPercentage: 100,
          refundAmount: payment.refundedAmount,
          actor: req.user._id,
          actorRole: 'admin',
          cancelledAt: new Date(),
        };
      }
      await booking.save();
    }

    await Invoice.updateOne(
      { payment: payment._id },
      {
        $set: {
          status: payment.status === 'Refunded' ? 'Refunded' : 'PartiallyRefunded',
        },
      }
    );

    await recordAuditLog({
      req,
      action: 'PAYMENT_REFUNDED',
      entityType: 'Payment',
      entityId: payment._id.toString(),
      before: {
        status: prevStatus,
        refundedAmount: prevRefundedAmount,
      },
      after: {
        status: payment.status,
        refundedAmount: payment.refundedAmount,
        refundId: refundRecord.refundId,
        refundAmount: refundAmountInr,
        reason,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Refund processed successfully',
      refund: refundRecord,
      payment: payment.toSafeJSON(),
      booking,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Refund processing failed',
      code: err.code || 'REFUND_ERROR',
    });
  }
};

// GET /api/payments/me
const getMyPayments = async (req, res) => {
  try {
    const payments = await Payment.find({ user: req.user._id })
      .populate({
        path: 'booking',
        select: 'pickupDate returnDate totalDays totalPrice status paymentStatus pickupLocation dropoffLocation vehicle',
        populate: { path: 'vehicle', select: 'name brand model registrationNumber' },
      })
      .sort({ createdAt: -1 });

    const paymentIds = payments.map((p) => p._id);
    const invoices = await Invoice.find({ payment: { $in: paymentIds } }).select(
      '_id invoiceNumber payment status'
    );
    const invoiceByPayment = new Map(invoices.map((inv) => [inv.payment.toString(), inv]));

    return res.status(200).json({
      success: true,
      count: payments.length,
      payments: payments.map((p) => ({
        ...p.toSafeJSON(),
        booking: p.booking,
        invoice: invoiceByPayment.get(p._id.toString()) || null,
      })),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch payments',
    });
  }
};

// GET /api/payments/:id/invoice
const getPaymentInvoice = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid payment or invoice ID' });
    }

    let invoice = await Invoice.findOne({
      $or: [{ _id: req.params.id }, { payment: req.params.id }, { booking: req.params.id }],
    });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
        code: 'INVOICE_NOT_FOUND',
      });
    }

    if (!isOwnerOrAdmin(invoice.user, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this invoice',
      });
    }

    const linkedBooking = invoice.booking
      ? await Booking.findById(invoice.booking).select('settlement.damageItems depositStatus').lean()
      : null;
    const damageItems = linkedBooking?.settlement?.damageItems || [];

    if (String(req.query.format || '').toLowerCase() === 'html') {
      const html = renderInvoiceHtml(invoice, damageItems);
      res.set('Content-Type', 'text/html; charset=utf-8');
      if (String(req.query.download || '') === '1') {
        res.set(
          'Content-Disposition',
          `attachment; filename="${invoice.invoiceNumber}.html"`
        );
      }
      return res.status(200).send(html);
    }

    return res.status(200).json({
      success: true,
      invoice: {
        ...invoice.toObject(),
        damageItems,
      },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve invoice',
    });
  }
};

// POST /api/payments/:id/reconcile (Owner or Admin) — gateway timeout reconciliation by orderId
const reconcilePaymentByOrder = async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment record not found',
        code: 'PAYMENT_NOT_FOUND',
      });
    }

    if (!isOwnerOrAdmin(payment.user, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not own this payment',
      });
    }

    if (['Captured', 'PartiallyRefunded', 'Refunded'].includes(payment.status)) {
      return res.status(200).json({
        success: true,
        reconciled: false,
        message: 'Payment is already settled',
        payment: payment.toSafeJSON(),
      });
    }

    assertGatewayConfigured();
    const orderPayments = await fetchRazorpayOrderPayments(payment.orderId);
    const items = Array.isArray(orderPayments?.items) ? orderPayments.items : [];
    const captured = items.find((item) => item.status === 'captured');

    if (!captured) {
      return res.status(200).json({
        success: true,
        reconciled: false,
        message: 'No captured gateway payment found yet for this order',
        payment: payment.toSafeJSON(),
      });
    }

    const booking = await Booking.findById(payment.booking).populate('vehicle');
    const result = await synchronizePaymentCapture({
      payment,
      booking,
      paymentId: captured.id,
      method: captured.method || '',
      source: 'reconcile:order_fetch',
    });

    return res.status(200).json({
      success: true,
      reconciled: true,
      payment: result.payment.toSafeJSON(),
      booking: result.booking,
      invoice: result.invoice,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to reconcile payment',
      code: err.code || 'RECONCILE_ERROR',
    });
  }
};

module.exports = {
  createPaymentOrder,
  verifyPayment,
  handleWebhook,
  refundPayment,
  getMyPayments,
  getPaymentInvoice,
  reconcilePaymentByOrder,
  synchronizePaymentCapture,
};
