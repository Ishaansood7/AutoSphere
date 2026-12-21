const Booking = require('../models/Booking');
const { releaseLoyaltyCardUsage } = require('./loyaltyService');
const { initiateDepositRefundForBooking } = require('./depositSettlementService');
const { sendReturnReminderEmail } = require('./emailService');

let expiryTimer = null;

function getHoldDurationMinutes() {
  const raw = Number(process.env.BOOKING_HOLD_MINUTES ?? 15);
  return Number.isFinite(raw) && raw >= 1 ? raw : 15;
}

function computeHoldExpiresAt(from = new Date()) {
  return new Date(from.getTime() + getHoldDurationMinutes() * 60 * 1000);
}

/**
 * Mark expired unpaid Pending holds as Cancelled so their vehicle dates are released.
 */
async function expireStalePendingBookings(now = new Date()) {
  const filter = {
    status: 'Pending',
    paymentStatus: 'Unpaid',
    holdExpiresAt: { $ne: null, $lte: now },
  };
  const staleBookings = await Booking.find(filter).select('_id').lean();
  if (staleBookings.length === 0) return 0;

  const result = await Booking.updateMany(filter, {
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
  });

  await Promise.all(
    staleBookings.map((b) => releaseLoyaltyCardUsage({ bookingId: b._id }).catch(() => {}))
  );

  return result.modifiedCount || 0;
}

/**
 * Automatically deduct unpaid post-trip charges from security deposit after 7 days
 * and initiate refund of any remaining deposit once inspection has passed.
 */
async function processOverdueSettlements(now = new Date()) {
  const overdueBookings = await Booking.find({
    'settlement.settlementPaymentStatus': 'Pending',
    'settlement.inspectionPassed': true,
    'settlement.dueDeadlineAt': { $ne: null, $lte: now },
  }).limit(25);

  let processed = 0;
  for (const booking of overdueBookings) {
    const s = booking.settlement;
    const depositHeld = Math.max(0, Math.round(Number(s.depositHeld || 0)));
    const deducted = Math.min(depositHeld, Math.round(Number(s.totalPendingCharges || 0)));
    s.settlementPaymentStatus = 'DeductedFromDeposit';
    s.depositDeducted = deducted;
    s.depositRefunded = Math.max(0, depositHeld - deducted);

    await initiateDepositRefundForBooking({
      booking,
      actorId: null,
      reason: 'Auto-deducted overdue return charges after 7-day window and refunded remainder',
    });
    processed += 1;
  }
  return processed;
}

/**
 * Send idempotent 24-hour return reminder emails for Active/Confirmed bookings.
 */
async function sendUpcomingReturnReminders(now = new Date()) {
  const windowEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const candidates = await Booking.find({
    status: { $in: ['Active', 'Confirmed'] },
    returnDate: { $gt: now, $lte: windowEnd },
    'alerts.returnReminderSentAt': null,
  })
    .select('_id')
    .limit(25)
    .lean();

  let sent = 0;
  for (const item of candidates) {
    const claimed = await Booking.findOneAndUpdate(
      { _id: item._id, 'alerts.returnReminderSentAt': null },
      { $set: { 'alerts.returnReminderSentAt': now } },
      { returnDocument: 'after' }
    )
      .populate('user', 'name email')
      .populate('vehicle', 'name');

    if (claimed?.user?.email) {
      await sendReturnReminderEmail({
        to: claimed.user.email,
        name: claimed.user.name,
        bookingId: claimed._id,
        vehicleName: claimed.vehicle?.name,
        returnDate: claimed.returnDate,
        dropoffLocation: claimed.dropoffLocation,
        allowedTotalKm: claimed.priceBreakdown?.allowedTotalKm ?? claimed.totalDays * 250,
        extraKmChargeInr: claimed.priceBreakdown?.extraKmChargeInr ?? 12,
      }).catch(() => {});
      sent += 1;
    }
  }
  return sent;
}

function startHoldExpiryJob(intervalMs = 60 * 1000) {
  if (expiryTimer) return expiryTimer;

  // Run an initial sweep cleanly without crashing server startup if transient DB hiccup occurs.
  expireStalePendingBookings().catch((err) => {
    console.error('Initial hold expiry sweep failed:', err.message);
  });
  processOverdueSettlements().catch((err) => {
    console.error('Initial overdue settlement sweep failed:', err.message);
  });
  sendUpcomingReturnReminders().catch((err) => {
    console.error('Initial return reminder sweep failed:', err.message);
  });

  expiryTimer = setInterval(() => {
    expireStalePendingBookings().catch((err) => {
      console.error('Hold expiry sweep failed:', err.message);
    });
    processOverdueSettlements().catch((err) => {
      console.error('Overdue settlement sweep failed:', err.message);
    });
    sendUpcomingReturnReminders().catch((err) => {
      console.error('Return reminder sweep failed:', err.message);
    });
  }, intervalMs);

  if (typeof expiryTimer.unref === 'function') {
    expiryTimer.unref();
  }

  return expiryTimer;
}

function stopHoldExpiryJob() {
  if (expiryTimer) {
    clearInterval(expiryTimer);
    expiryTimer = null;
  }
}

module.exports = {
  getHoldDurationMinutes,
  computeHoldExpiresAt,
  expireStalePendingBookings,
  processOverdueSettlements,
  sendUpcomingReturnReminders,
  startHoldExpiryJob,
  stopHoldExpiryJob,
};
