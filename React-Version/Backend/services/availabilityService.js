const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function getMaxBookingDays() {
  const configured = Number(process.env.MAX_BOOKING_DAYS || 30);
  return Number.isFinite(configured) && configured >= 1 ? configured : 30;
}

/**
 * Parse a booking date from YYYY-MM-DD, ISO string, or epoch milliseconds into UTC Date.
 */
function parseUtcDate(value, fieldLabel = 'date') {
  if (value === undefined || value === null || value === '') {
    const err = new Error(`${fieldLabel} is required`);
    err.statusCode = 400;
    err.code = 'INVALID_DATE';
    throw err;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const dateOnlyMatch = trimmed.match(DATE_ONLY_REGEX);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
      const parsed = new Date(utcMs);
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
      ) {
        const err = new Error(`Invalid ${fieldLabel}`);
        err.statusCode = 400;
        err.code = 'INVALID_DATE';
        throw err;
      }
      return { date: parsed, isDateOnly: true };
    }
  }

  const numericOrStr = typeof value === 'string' && /^\d+$/.test(value.trim())
    ? Number(value.trim())
    : value;

  const parsed = new Date(numericOrStr);
  if (Number.isNaN(parsed.getTime())) {
    const err = new Error(`Invalid ${fieldLabel}`);
    err.statusCode = 400;
    err.code = 'INVALID_DATE';
    throw err;
  }

  return { date: parsed, isDateOnly: false };
}

/**
 * Validate pickup and return dates against UTC rules, past-pickup rules, and max duration.
 */
function validateBookingDateRange(pickupInput, returnInput, { allowPastPickup = false } = {}) {
  const { date: pickupDate, isDateOnly: pickupIsDateOnly } = parseUtcDate(pickupInput, 'pickupDate');
  const { date: returnDate } = parseUtcDate(returnInput, 'returnDate');

  if (!allowPastPickup) {
    const now = new Date();
    if (pickupIsDateOnly) {
      const todayUtcStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      if (pickupDate.getTime() < todayUtcStart) {
        const err = new Error('Pickup date cannot be in the past');
        err.statusCode = 400;
        err.code = 'PAST_PICKUP_DATE';
        throw err;
      }
    } else if (pickupDate.getTime() < now.getTime() - 60 * 1000) {
      const err = new Error('Pickup date and time cannot be in the past');
      err.statusCode = 400;
      err.code = 'PAST_PICKUP_DATE';
      throw err;
    }
  }

  if (returnDate <= pickupDate) {
    const err = new Error('Return date must be after pickup date');
    err.statusCode = 400;
    err.code = 'INVALID_DATE_RANGE';
    throw err;
  }

  const days = Math.max(1, Math.ceil((returnDate.getTime() - pickupDate.getTime()) / DAY_MS));
  const maxDays = getMaxBookingDays();
  if (days > maxDays) {
    const err = new Error(`Maximum rental duration is ${maxDays} days`);
    err.statusCode = 400;
    err.code = 'MAX_DURATION_EXCEEDED';
    throw err;
  }

  return { pickupDate, returnDate, days };
}

function buildActiveHoldQuery(now = new Date()) {
  return {
    $or: [
      { status: { $in: ['Confirmed', 'Active'] } },
      {
        status: 'Pending',
        $or: [{ holdExpiresAt: { $gt: now } }, { holdExpiresAt: null }],
      },
    ],
  };
}

/**
 * Check vehicle status, blackout dates, and overlapping active/non-expired-pending bookings.
 */
async function checkVehicleAvailability(vehicle, pickupDate, returnDate, { excludeBookingId, session } = {}) {
  if (!vehicle) {
    return {
      available: false,
      reason: 'Vehicle not found',
      conflicts: [],
    };
  }

  const status = vehicle.status || (vehicle.available === false ? 'Maintenance' : 'Available');
  if (status !== 'Available' || vehicle.available === false) {
    return {
      available: false,
      reason: `Vehicle is currently ${status.toLowerCase()} and cannot be booked`,
      conflicts: [{ source: 'vehicle_status', status }],
    };
  }

  const blackoutConflicts = (vehicle.blackoutDates || [])
    .filter((entry) => {
      const start = new Date(entry.startDate);
      const end = new Date(entry.endDate);
      return start < returnDate && end > pickupDate;
    })
    .map((entry) => ({
      source: 'blackout',
      startDate: entry.startDate,
      endDate: entry.endDate,
      reason: entry.reason || 'Scheduled maintenance blackout',
    }));

  if (blackoutConflicts.length > 0) {
    return {
      available: false,
      reason: 'Vehicle is unavailable due to a scheduled maintenance or blackout period',
      conflicts: blackoutConflicts,
    };
  }

  const now = new Date();
  const bookingFilter = {
    vehicle: vehicle._id,
    pickupDate: { $lt: returnDate },
    returnDate: { $gt: pickupDate },
    ...buildActiveHoldQuery(now),
  };

  if (excludeBookingId) {
    bookingFilter._id = { $ne: excludeBookingId };
  }

  let query = Booking.find(bookingFilter)
    .select('pickupDate returnDate status')
    .sort({ pickupDate: 1 });

  if (session) {
    query = query.session(session);
  }

  const overlappingBookings = await query;

  if (overlappingBookings.length > 0) {
    return {
      available: false,
      reason: 'Vehicle is already reserved for the selected dates',
      conflicts: overlappingBookings.map((b) => ({
        source: 'booking',
        startDate: b.pickupDate,
        endDate: b.returnDate,
      })),
    };
  }

  return {
    available: true,
    reason: null,
    conflicts: [],
  };
}

/**
 * Return a Set of vehicle ID strings unavailable during [pickupDate, returnDate).
 */
async function getUnavailableVehicleIds(pickupDate, returnDate) {
  const now = new Date();

  const [conflictingBookings, blackoutVehicles] = await Promise.all([
    Booking.find({
      pickupDate: { $lt: returnDate },
      returnDate: { $gt: pickupDate },
      ...buildActiveHoldQuery(now),
    }).distinct('vehicle'),
    Vehicle.find({
      $or: [
        { available: false },
        { status: { $ne: 'Available' } },
        {
          blackoutDates: {
            $elemMatch: {
              startDate: { $lt: returnDate },
              endDate: { $gt: pickupDate },
            },
          },
        },
      ],
    }).distinct('_id'),
  ]);

  const unavailable = new Set();
  for (const id of conflictingBookings) unavailable.add(String(id));
  for (const id of blackoutVehicles) unavailable.add(String(id));
  return unavailable;
}

module.exports = {
  DAY_MS,
  getMaxBookingDays,
  parseUtcDate,
  validateBookingDateRange,
  buildActiveHoldQuery,
  checkVehicleAvailability,
  getUnavailableVehicleIds,
};
