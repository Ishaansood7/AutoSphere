const { DAY_MS } = require('./availabilityService');
const PricingRule = require('../models/PricingRule');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');

const MIN_DYNAMIC_MULTIPLIER = 0.75;
const MAX_DYNAMIC_MULTIPLIER = 1.5;

const PROTECTION_PLANS = {
  basic: {
    id: 'basic',
    title: 'Basic (Included)',
    dailyRate: 0,
    description: 'Standard third-party liability coverage included with rental.',
  },
  standard: {
    id: 'standard',
    title: 'Standard Protection',
    dailyRate: 400,
    description: 'Collision damage waiver with reduced deductible.',
  },
  premium: {
    id: 'premium',
    title: 'Premium Peace of Mind',
    dailyRate: 900,
    description: 'Zero excess coverage & 24/7 priority roadside concierge.',
  },
};

const ADDON_CATALOG = {
  gps: {
    id: 'gps',
    label: 'Advanced GPS Navigation',
    type: 'perDay',
    amount: 250,
  },
  delivery: {
    id: 'delivery',
    label: 'Concierge Doorstep Delivery',
    type: 'flat',
    amount: 750,
  },
  child_seat: {
    id: 'child_seat',
    label: 'Child Safety Seat',
    type: 'perDay',
    amount: 200,
  },
};

function getServiceFeeInr() {
  const val = Number(process.env.BOOKING_SERVICE_FEE_INR ?? 199);
  return Number.isFinite(val) && val >= 0 ? Math.round(val) : 199;
}

function getTaxRatePercent() {
  const val = Number(process.env.BOOKING_TAX_RATE_PERCENT ?? 0);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

function computeRentalDays(pickupDate, returnDate) {
  const diffMs = new Date(returnDate).getTime() - new Date(pickupDate).getTime();
  return Math.max(1, Math.ceil(diffMs / DAY_MS));
}

function normalizeProtectionPlan(planInput) {
  const key = String(planInput || 'basic').trim().toLowerCase();
  const plan = PROTECTION_PLANS[key];
  if (!plan) {
    const err = new Error(`Invalid protectionPlan "${planInput}". Allowed: ${Object.keys(PROTECTION_PLANS).join(', ')}`);
    err.statusCode = 400;
    err.code = 'INVALID_PROTECTION_PLAN';
    throw err;
  }
  return plan;
}

function normalizeAddOns(addOnsInput) {
  if (addOnsInput === undefined || addOnsInput === null || addOnsInput === '') {
    return [];
  }
  const rawList = Array.isArray(addOnsInput)
    ? addOnsInput
    : String(addOnsInput)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

  const uniqueIds = [];
  const seen = new Set();

  for (const rawId of rawList) {
    const id = String(rawId || '').trim().toLowerCase();
    if (!id) continue;
    if (!ADDON_CATALOG[id]) {
      const err = new Error(`Invalid add-on "${rawId}". Allowed: ${Object.keys(ADDON_CATALOG).join(', ')}`);
      err.statusCode = 400;
      err.code = 'INVALID_ADDON';
      throw err;
    }
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  return uniqueIds;
}

function resolveAllowedKmForBooking(vehicle, days) {
  const safeDays = Math.max(1, Math.floor(Number(days) || 1));
  const baseKmPerDay = Math.max(0, Math.round(Number(vehicle?.mileageLimitPerDay ?? 250)));
  const extraKmChargeInr = Math.max(0, Math.round(Number(vehicle?.extraKmChargeInr ?? 12)));

  let kmPerDay = baseKmPerDay;
  if (Array.isArray(vehicle?.mileageRules) && vehicle.mileageRules.length > 0) {
    const matched = [...vehicle.mileageRules]
      .sort((a, b) => (b.minDays || 1) - (a.minDays || 1))
      .find(
        (rule) =>
          safeDays >= (Number(rule.minDays) || 1) &&
          (rule.maxDays === null || rule.maxDays === undefined || safeDays <= Number(rule.maxDays))
      );
    if (matched) {
      kmPerDay = Math.max(0, Math.round(Number(matched.kmPerDay)));
    }
  }

  return {
    kmPerDay,
    allowedTotalKm: kmPerDay * safeDays,
    extraKmChargeInr,
  };
}

async function computeFleetUtilizationPercent({ pickupDate, returnDate, category = '', hub = '' }) {
  const vehicleFilter = { status: 'Available' };
  if (category) vehicleFilter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  if (hub) vehicleFilter.location = new RegExp(`^${hub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

  const matchingVehicles = await Vehicle.find(vehicleFilter).select('_id').lean();
  if (matchingVehicles.length === 0) return 0;

  const vehicleIds = matchingVehicles.map((v) => v._id);
  const now = new Date();
  const overlapping = await Booking.distinct('vehicle', {
    vehicle: { $in: vehicleIds },
    pickupDate: { $lt: new Date(returnDate) },
    returnDate: { $gt: new Date(pickupDate) },
    $or: [
      { status: { $in: ['Confirmed', 'Active'] } },
      { status: 'Pending', $or: [{ holdExpiresAt: null }, { holdExpiresAt: { $gt: now } }] },
    ],
  });

  return Math.round((overlapping.length / matchingVehicles.length) * 100);
}

/**
 * Evaluate active dynamic pricing rules (weekend, seasonal, duration, demand, hub)
 * with bounded multiplier guardrails [0.75x .. 1.50x].
 */
async function evaluateDynamicPricing({
  vehicle,
  pickupDate,
  returnDate,
  pickupLocation = '',
}) {
  const days = computeRentalDays(pickupDate, returnDate);
  const baseDailyRate = Math.max(0, Math.round(Number(vehicle?.pricePerDay || 0)));
  const targetHub = String(pickupLocation || vehicle?.location || '').trim().toLowerCase();
  const targetCategory = String(vehicle?.category || '').trim().toLowerCase();

  const rules = await PricingRule.find({ isActive: true }).lean();
  const adjustments = [];
  let totalPercent = 0;
  let cachedUtilization = null;

  const startMs = new Date(pickupDate).getTime();

  for (const rule of rules) {
    if (rule.category && String(rule.category).trim().toLowerCase() !== targetCategory) {
      continue;
    }
    if (rule.hub && String(rule.hub).trim().toLowerCase() !== targetHub) {
      continue;
    }

    let appliedPercent = 0;

    if (rule.ruleType === 'weekend') {
      const weekendDaysSet = new Set(Array.isArray(rule.daysOfWeek) ? rule.daysOfWeek : [5, 6, 0]);
      let matchedDays = 0;
      for (let i = 0; i < days; i += 1) {
        const dayOfWeek = new Date(startMs + i * DAY_MS).getUTCDay();
        if (weekendDaysSet.has(dayOfWeek)) matchedDays += 1;
      }
      if (matchedDays > 0) {
        appliedPercent = Number(((rule.adjustmentPercent * matchedDays) / days).toFixed(2));
      }
    } else if (rule.ruleType === 'seasonal') {
      if (rule.startDate && rule.endDate) {
        const sMs = new Date(rule.startDate).getTime();
        const eMs = new Date(rule.endDate).getTime();
        let matchedDays = 0;
        for (let i = 0; i < days; i += 1) {
          const dMs = startMs + i * DAY_MS;
          if (dMs >= sMs && dMs <= eMs) matchedDays += 1;
        }
        if (matchedDays > 0) {
          appliedPercent = Number(((rule.adjustmentPercent * matchedDays) / days).toFixed(2));
        }
      }
    } else if (rule.ruleType === 'duration') {
      if (days >= (Number(rule.minDays) || 1)) {
        appliedPercent = Number(rule.adjustmentPercent || 0);
      }
    } else if (rule.ruleType === 'hub') {
      if (rule.hub && String(rule.hub).trim().toLowerCase() === targetHub) {
        appliedPercent = Number(rule.adjustmentPercent || 0);
      }
    } else if (rule.ruleType === 'demand') {
      if (cachedUtilization === null) {
        cachedUtilization = await computeFleetUtilizationPercent({
          pickupDate,
          returnDate,
          category: rule.category || vehicle?.category || '',
          hub: rule.hub || '',
        });
      }
      if (cachedUtilization >= (Number(rule.minUtilizationPercent) || 75)) {
        appliedPercent = Number(rule.adjustmentPercent || 0);
      }
    }

    if (appliedPercent !== 0) {
      totalPercent += appliedPercent;
      adjustments.push({
        name: rule.name,
        ruleType: rule.ruleType,
        percent: appliedPercent,
      });
    }
  }

  const rawMultiplier = 1 + totalPercent / 100;
  const dynamicMultiplier = Number(
    Math.min(MAX_DYNAMIC_MULTIPLIER, Math.max(MIN_DYNAMIC_MULTIPLIER, rawMultiplier)).toFixed(4)
  );
  const effectiveDailyRate = Math.round(baseDailyRate * dynamicMultiplier);
  const baseSubtotalUnadjusted = baseDailyRate * days;
  const dynamicBaseSubtotal = effectiveDailyRate * days;
  const dynamicAdjustmentAmount = dynamicBaseSubtotal - baseSubtotalUnadjusted;

  return {
    baseDailyRate,
    effectiveDailyRate,
    dynamicMultiplier,
    dynamicBaseSubtotal,
    dynamicAdjustmentAmount,
    dynamicAdjustments: adjustments,
    utilizationPercent: cachedUtilization,
  };
}

/**
 * Authoritatively calculate booking charges in INR from server vehicle pricing and catalog rates.
 */
function calculateBookingQuote({
  vehicle,
  pickupDate,
  returnDate,
  protectionPlan = 'basic',
  paymentPlan = 'full',
  addOns = [],
  dailyRateOverride = null,
  dynamicPricing = null,
  discountAmount = 0,
  discountSource = 'none',
  loyaltyTier = null,
  campaignCode = null,
}) {
  const days = computeRentalDays(pickupDate, returnDate);
  const baseDailyRate = Math.max(
    0,
    Math.round(Number(dailyRateOverride !== null ? dailyRateOverride : vehicle.pricePerDay))
  );
  const effectiveDailyRate =
    dailyRateOverride === null && dynamicPricing
      ? Math.max(0, Math.round(Number(dynamicPricing.effectiveDailyRate)))
      : baseDailyRate;
  const dailyRate = effectiveDailyRate;
  const baseSubtotal =
    dailyRateOverride === null && dynamicPricing
      ? dynamicPricing.dynamicBaseSubtotal
      : days * dailyRate;
  const dynamicMultiplier =
    dailyRateOverride === null && dynamicPricing ? dynamicPricing.dynamicMultiplier : 1;
  const dynamicAdjustmentAmount =
    dailyRateOverride === null && dynamicPricing ? dynamicPricing.dynamicAdjustmentAmount : 0;
  const dynamicAdjustments =
    dailyRateOverride === null && dynamicPricing ? dynamicPricing.dynamicAdjustments || [] : [];

  const plan = normalizeProtectionPlan(protectionPlan);
  const protectionSubtotal = plan.dailyRate * days;

  const addOnIds = normalizeAddOns(addOns);
  const addOnLines = addOnIds.map((id) => {
    const item = ADDON_CATALOG[id];
    const amount = item.type === 'perDay' ? item.amount * days : item.amount;
    return {
      id: item.id,
      label: item.label,
      amount,
    };
  });
  const addonsSubtotal = addOnLines.reduce((sum, item) => sum + item.amount, 0);

  const serviceFee = getServiceFeeInr();
  const preDiscountSubtotal = baseSubtotal + protectionSubtotal + addonsSubtotal + serviceFee;
  const safeDiscountAmount = Math.min(
    preDiscountSubtotal,
    Math.max(0, Math.round(Number(discountAmount) || 0))
  );
  const taxableAmount = Math.max(0, preDiscountSubtotal - safeDiscountAmount);

  const taxRatePercent = getTaxRatePercent();
  const taxAmount = Math.round((taxableAmount * taxRatePercent) / 100);
  const rentalTotal = taxableAmount + taxAmount;

  const securityDeposit = Math.max(0, Math.round(Number(vehicle.deposit ?? 5000)));
  const grandTotalWithDeposit = rentalTotal + securityDeposit;
  const normalizedPaymentPlan = paymentPlan === 'deposit_first' ? 'deposit_first' : 'full';
  const upfrontPayableInr =
    normalizedPaymentPlan === 'deposit_first'
      ? securityDeposit > 0
        ? securityDeposit
        : Math.min(grandTotalWithDeposit, 1000)
      : grandTotalWithDeposit;
  const remainingRentalBalanceInr = Math.max(0, grandTotalWithDeposit - upfrontPayableInr);
  const mileageAllowance = resolveAllowedKmForBooking(vehicle, days);

  return {
    currency: 'INR',
    days,
    dailyRate,
    baseDailyRate,
    dynamicMultiplier,
    dynamicAdjustmentAmount,
    dynamicAdjustments,
    baseSubtotal,
    protectionPlan: plan.id,
    protectionDailyRate: plan.dailyRate,
    protectionSubtotal,
    addOns: addOnLines,
    addOnIds,
    addonsSubtotal,
    serviceFee,
    preDiscountSubtotal,
    discountAmount: safeDiscountAmount,
    discountSource: safeDiscountAmount > 0 ? discountSource : 'none',
    loyaltyTier: loyaltyTier || null,
    campaignCode:
      safeDiscountAmount > 0 && (discountSource === 'campaign' || discountSource === 'loyalty_card')
        ? campaignCode
        : null,
    taxRatePercent,
    taxAmount,
    securityDeposit,
    rentalTotal,
    grandTotalWithDeposit,
    paymentPlan: normalizedPaymentPlan,
    upfrontPayableInr,
    remainingRentalBalanceInr,
    kmPerDay: mileageAllowance.kmPerDay,
    allowedTotalKm: mileageAllowance.allowedTotalKm,
    extraKmChargeInr: mileageAllowance.extraKmChargeInr,
  };
}

module.exports = {
  PROTECTION_PLANS,
  ADDON_CATALOG,
  computeRentalDays,
  normalizeProtectionPlan,
  normalizeAddOns,
  resolveAllowedKmForBooking,
  evaluateDynamicPricing,
  calculateBookingQuote,
};
