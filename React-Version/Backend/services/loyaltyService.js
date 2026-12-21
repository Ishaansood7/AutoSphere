const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const Campaign = require('../models/Campaign');
const LoyaltyCard = require('../models/LoyaltyCard');
const LoyaltyRedemption = require('../models/LoyaltyRedemption');
const { ADDON_CATALOG } = require('./pricingService');

const LOYALTY_TIERS = [
  { name: 'Bronze', minSpendInr: 0, discountPercent: 0 },
  { name: 'Silver', minSpendInr: 25000, discountPercent: 3 },
  { name: 'Gold', minSpendInr: 75000, discountPercent: 5 },
  { name: 'Platinum', minSpendInr: 150000, discountPercent: 8 },
];

const TIER_RANK = {
  Bronze: 0,
  Silver: 1,
  Gold: 2,
  Platinum: 3,
};

function computeLoyaltyProfile({ lifetimeSpendInr = 0, completedTrips = 0 } = {}) {
  const spend = Math.max(0, Math.round(Number(lifetimeSpendInr) || 0));
  const trips = Math.max(0, Math.floor(Number(completedTrips) || 0));

  let current = LOYALTY_TIERS[0];
  let next = LOYALTY_TIERS[1];

  for (let i = 0; i < LOYALTY_TIERS.length; i += 1) {
    if (spend >= LOYALTY_TIERS[i].minSpendInr) {
      current = LOYALTY_TIERS[i];
      next = LOYALTY_TIERS[i + 1] || null;
    }
  }

  return {
    tier: current.name,
    discountPercent: current.discountPercent,
    lifetimeSpendInr: spend,
    completedTrips: trips,
    currency: 'INR',
    nextTier: next ? next.name : null,
    remainingForNextTierInr: next ? Math.max(0, next.minSpendInr - spend) : 0,
  };
}

async function getUserLoyaltyProfile(userId) {
  if (!userId) {
    return computeLoyaltyProfile({ lifetimeSpendInr: 0, completedTrips: 0 });
  }
  const [payments, completedTrips] = await Promise.all([
    Payment.find({
      user: userId,
      status: { $in: ['Captured', 'PartiallyRefunded', 'Refunded'] },
    }).select('amount refundedAmount'),
    Booking.countDocuments({ user: userId, status: 'Completed' }),
  ]);

  const lifetimeSpendInr = payments.reduce(
    (sum, p) => sum + Math.max(0, (Number(p.amount) || 0) - (Number(p.refundedAmount) || 0)),
    0
  );
  return computeLoyaltyProfile({ lifetimeSpendInr, completedTrips });
}

function evaluateCampaignDiscount(campaign, rentalSubtotalInr) {
  const subtotal = Math.max(0, Math.round(Number(rentalSubtotalInr) || 0));
  if (!campaign || !campaign.isActive) {
    return { valid: false, reason: 'Campaign code is inactive' };
  }
  if (new Date(campaign.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: 'Campaign code has expired' };
  }
  if (campaign.usedCount >= campaign.maxUses) {
    return { valid: false, reason: 'Campaign redemption limit reached' };
  }
  if (subtotal < (campaign.minSpendInr || 0)) {
    return {
      valid: false,
      reason: `Minimum spend of INR ${campaign.minSpendInr} is required`,
    };
  }

  let rawDiscount =
    campaign.discountType === 'percent'
      ? Math.round((subtotal * campaign.value) / 100)
      : Math.round(campaign.value);
  rawDiscount = Math.min(rawDiscount, campaign.maxDiscountInr || rawDiscount, subtotal);

  return {
    valid: true,
    code: campaign.code,
    discountInr: Math.max(0, rawDiscount),
  };
}

function evaluateLoyaltyCardDiscount({
  card,
  userId = null,
  userTier = 'Bronze',
  subtotalInr = 0,
  totalDays = 1,
  vehicleCategory = '',
  selectedAddOns = [],
  userRedemptionCount = 0,
}) {
  const subtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  const days = Math.max(1, Math.floor(Number(totalDays) || 1));

  if (!card || card.status !== 'Active') {
    return { valid: false, statusCode: 400, reason: 'Loyalty card is paused or revoked' };
  }
  const now = Date.now();
  if (card.startsAt && new Date(card.startsAt).getTime() > now) {
    return { valid: false, statusCode: 400, reason: 'Loyalty card is not active yet' };
  }
  if (new Date(card.expiresAt).getTime() <= now) {
    return { valid: false, statusCode: 400, reason: 'Loyalty card has expired' };
  }
  if (card.assignedUser) {
    if (!userId || String(card.assignedUser) !== String(userId)) {
      return {
        valid: false,
        statusCode: 403,
        reason: 'This loyalty card is assigned to another account',
      };
    }
  }
  if ((TIER_RANK[userTier] ?? 0) < (TIER_RANK[card.minTier] ?? 0)) {
    return {
      valid: false,
      statusCode: 400,
      reason: `Requires ${card.minTier} loyalty tier or higher`,
    };
  }
  if (card.usedCount >= card.maxUsesTotal) {
    return { valid: false, statusCode: 400, reason: 'Loyalty card redemption limit reached' };
  }
  if (userId && userRedemptionCount >= (card.maxUsesPerUser || 1)) {
    return {
      valid: false,
      statusCode: 400,
      reason: 'You have already used this loyalty card the maximum number of times',
    };
  }
  if (days < (card.minDays || 1)) {
    return {
      valid: false,
      statusCode: 400,
      reason: `Minimum ${card.minDays} rental day(s) required for this reward`,
    };
  }
  if (subtotal < (card.minSpendInr || 0)) {
    return {
      valid: false,
      statusCode: 400,
      reason: `Minimum spend of INR ${card.minSpendInr} is required`,
    };
  }
  if (Array.isArray(card.allowedCategories) && card.allowedCategories.length > 0) {
    const normalizedCat = String(vehicleCategory || '').trim().toLowerCase();
    const allowed = card.allowedCategories.map((c) => String(c).trim().toLowerCase());
    if (!normalizedCat || !allowed.includes(normalizedCat)) {
      return {
        valid: false,
        statusCode: 400,
        reason: `Valid only for ${card.allowedCategories.join(', ')} vehicles`,
      };
    }
  }

  let rawDiscount = 0;
  if (card.rewardType === 'percent') {
    rawDiscount = Math.round((subtotal * card.value) / 100);
    rawDiscount = Math.min(rawDiscount, card.maxDiscountInr || rawDiscount, subtotal);
  } else if (card.rewardType === 'flat') {
    rawDiscount = Math.min(Math.round(card.value), subtotal);
  } else if (card.rewardType === 'free_addon') {
    const addon = ADDON_CATALOG[card.freeAddonId];
    if (!addon) {
      return { valid: false, statusCode: 400, reason: 'Reward add-on configuration is invalid' };
    }
    const normalizedAddOns = Array.isArray(selectedAddOns)
      ? selectedAddOns.map((id) => String(id).trim().toLowerCase())
      : [];
    if (!normalizedAddOns.includes(addon.id)) {
      return {
        valid: false,
        statusCode: 400,
        reason: `Select "${addon.label}" add-on to redeem this complimentary reward`,
      };
    }
    const addonFee = addon.type === 'perDay' ? addon.amount * days : addon.amount;
    rawDiscount = Math.min(addonFee, subtotal);
  }

  return {
    valid: true,
    code: card.code,
    title: card.title,
    discountInr: Math.max(0, rawDiscount),
  };
}

async function resolveBookingDiscount({
  userId,
  subtotalInr,
  totalDays = 1,
  vehicleCategory = '',
  selectedAddOns = [],
  campaignCode = '',
}) {
  const subtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  const loyalty = await getUserLoyaltyProfile(userId);
  const loyaltyDiscountInr = Math.round((subtotal * loyalty.discountPercent) / 100);

  let loyaltyCard = null;
  let loyaltyCardDiscountInr = 0;
  let campaign = null;
  let campaignDiscountInr = 0;

  const trimmedCode = String(campaignCode || '').trim().toUpperCase();
  if (trimmedCode) {
    loyaltyCard = await LoyaltyCard.findOne({ code: trimmedCode });
    if (loyaltyCard) {
      const userRedemptionCount = userId
        ? await LoyaltyRedemption.countDocuments({
            card: loyaltyCard._id,
            user: userId,
            status: { $in: ['Reserved', 'Redeemed'] },
          })
        : 0;
      const evaluation = evaluateLoyaltyCardDiscount({
        card: loyaltyCard,
        userId,
        userTier: loyalty.tier,
        subtotalInr: subtotal,
        totalDays,
        vehicleCategory,
        selectedAddOns,
        userRedemptionCount,
      });
      if (!evaluation.valid) {
        const err = new Error(evaluation.reason);
        err.statusCode = evaluation.statusCode || 400;
        err.code = evaluation.statusCode === 403 ? 'LOYALTY_CARD_FORBIDDEN' : 'INVALID_LOYALTY_CARD';
        throw err;
      }
      loyaltyCardDiscountInr = evaluation.discountInr;
    } else {
      campaign = await Campaign.findOne({ code: trimmedCode });
      if (!campaign) {
        const err = new Error('Loyalty card or promo code not found');
        err.statusCode = 400;
        err.code = 'INVALID_CAMPAIGN_CODE';
        throw err;
      }
      const evaluation = evaluateCampaignDiscount(campaign, subtotal);
      if (!evaluation.valid) {
        const err = new Error(evaluation.reason);
        err.statusCode = 400;
        err.code = 'INVALID_CAMPAIGN_CODE';
        throw err;
      }
      campaignDiscountInr = evaluation.discountInr;
    }
  }

  // Anti-stacking: apply whichever single benefit gives the customer the larger discount.
  if (loyaltyCard && loyaltyCardDiscountInr > 0 && loyaltyCardDiscountInr >= loyaltyDiscountInr) {
    return {
      discountAmount: loyaltyCardDiscountInr,
      discountSource: 'loyalty_card',
      loyaltyTier: loyalty.tier,
      loyaltyCardId: loyaltyCard._id,
      campaignId: null,
      campaignCode: loyaltyCard.code,
    };
  }

  if (campaignDiscountInr > 0 && campaignDiscountInr >= loyaltyDiscountInr) {
    return {
      discountAmount: campaignDiscountInr,
      discountSource: 'campaign',
      loyaltyTier: loyalty.tier,
      loyaltyCardId: null,
      campaignId: campaign._id,
      campaignCode: campaign.code,
    };
  }

  if (loyaltyDiscountInr > 0) {
    return {
      discountAmount: loyaltyDiscountInr,
      discountSource: 'loyalty',
      loyaltyTier: loyalty.tier,
      loyaltyCardId: null,
      campaignId: null,
      campaignCode: null,
    };
  }

  return {
    discountAmount: 0,
    discountSource: 'none',
    loyaltyTier: loyalty.tier,
    loyaltyCardId: null,
    campaignId: null,
    campaignCode: null,
  };
}

async function reserveLoyaltyCardUsage({ cardId, userId, bookingId, code, discountInr }) {
  const updatedCard = await LoyaltyCard.findOneAndUpdate(
    {
      _id: cardId,
      status: 'Active',
      $expr: { $lt: ['$usedCount', '$maxUsesTotal'] },
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: 'after' }
  );

  if (!updatedCard) {
    const err = new Error('Loyalty card redemption limit reached');
    err.statusCode = 409;
    err.code = 'LOYALTY_CARD_EXHAUSTED';
    throw err;
  }

  await LoyaltyRedemption.create({
    card: cardId,
    user: userId,
    booking: bookingId,
    code,
    discountInr,
    status: 'Reserved',
  });

  return updatedCard;
}

async function markLoyaltyCardRedeemed({ bookingId }) {
  if (!bookingId) return;
  await LoyaltyRedemption.findOneAndUpdate(
    { booking: bookingId, status: 'Reserved' },
    { $set: { status: 'Redeemed' } }
  );
}

async function releaseLoyaltyCardUsage({ bookingId }) {
  if (!bookingId) return;
  const released = await LoyaltyRedemption.findOneAndUpdate(
    { booking: bookingId, status: { $in: ['Reserved', 'Redeemed'] } },
    { $set: { status: 'Released' } },
    { returnDocument: 'before' }
  );
  if (released) {
    await LoyaltyCard.updateOne(
      { _id: released.card, usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } }
    );
  }
}

module.exports = {
  LOYALTY_TIERS,
  TIER_RANK,
  computeLoyaltyProfile,
  getUserLoyaltyProfile,
  evaluateCampaignDiscount,
  evaluateLoyaltyCardDiscount,
  resolveBookingDiscount,
  reserveLoyaltyCardUsage,
  markLoyaltyCardRedeemed,
  releaseLoyaltyCardUsage,
};
