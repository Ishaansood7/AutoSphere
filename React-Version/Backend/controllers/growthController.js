const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Review = require('../models/Review');
const CorporateAccount = require('../models/CorporateAccount');
const Campaign = require('../models/Campaign');
const LoyaltyCard = require('../models/LoyaltyCard');
const LoyaltyRedemption = require('../models/LoyaltyRedemption');
const BranchTransfer = require('../models/BranchTransfer');
const VehicleTelemetry = require('../models/VehicleTelemetry');
const NewsletterSubscriber = require('../models/NewsletterSubscriber');
const { recordAuditLog } = require('../services/auditService');
const {
  TIER_RANK,
  computeLoyaltyProfile,
  getUserLoyaltyProfile,
  evaluateCampaignDiscount,
  evaluateLoyaltyCardDiscount,
} = require('../services/loyaltyService');

// GET /api/growth/reviews?vehicleId=...
const getApprovedReviews = async (req, res) => {
  try {
    const filter = { status: 'Approved' };
    if (req.query.vehicleId) {
      if (!mongoose.Types.ObjectId.isValid(String(req.query.vehicleId))) {
        return res.status(400).json({ success: false, message: 'Invalid vehicleId' });
      }
      filter.vehicle = req.query.vehicleId;
    }

    const reviews = await Review.find(filter)
      .populate('user', 'name')
      .populate('vehicle', 'name brand model')
      .sort({ createdAt: -1 })
      .limit(50);

    const count = reviews.length;
    const avgRating =
      count > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10
        : 0;

    return res.status(200).json({
      success: true,
      count,
      avgRating,
      reviews,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load reviews' });
  }
};

// POST /api/growth/reviews (Customer — requires Completed owned booking)
const createReview = async (req, res) => {
  try {
    const { bookingId, rating, title = '', comment } = req.body || {};
    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (String(booking.user) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you do not own this booking' });
    }
    if (booking.status !== 'Completed') {
      return res.status(400).json({
        success: false,
        message: 'Reviews can only be submitted after trip completion',
        code: 'BOOKING_NOT_COMPLETED',
      });
    }

    const review = await Review.create({
      user: req.user._id,
      vehicle: booking.vehicle,
      booking: booking._id,
      rating,
      title,
      comment,
      status: 'Pending',
    });

    return res.status(201).json({
      success: true,
      message: 'Review submitted for moderation',
      review,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A review has already been submitted for this booking',
        code: 'DUPLICATE_REVIEW',
      });
    }
    return res.status(500).json({ success: false, message: 'Failed to submit review' });
  }
};

// GET /api/growth/loyalty/me
const getMyLoyaltyProfile = async (req, res) => {
  try {
    const loyalty = await getUserLoyaltyProfile(req.user._id);
    const now = new Date();
    const rawCards = await LoyaltyCard.find({
      status: 'Active',
      expiresAt: { $gt: now },
      $or: [{ assignedUser: req.user._id }, { assignedUser: null }],
    })
      .sort({ assignedUser: -1, createdAt: -1 })
      .limit(25)
      .lean();

    const redemptions = await LoyaltyRedemption.find({
      user: req.user._id,
      card: { $in: rawCards.map((c) => c._id) },
      status: { $in: ['Reserved', 'Redeemed'] },
    })
      .select('card')
      .lean();

    const usedByUserMap = new Map();
    for (const r of redemptions) {
      const k = String(r.card);
      usedByUserMap.set(k, (usedByUserMap.get(k) || 0) + 1);
    }

    const cards = rawCards
      .map((card) => {
        const userUsedCount = usedByUserMap.get(String(card._id)) || 0;
        const remainingTotal = Math.max(0, (card.maxUsesTotal || 1) - (card.usedCount || 0));
        const remainingForUser = Math.max(0, (card.maxUsesPerUser || 1) - userUsedCount);
        const eligibleByTier = (TIER_RANK[loyalty.tier] ?? 0) >= (TIER_RANK[card.minTier] ?? 0);
        return {
          ...card,
          isPersonal: Boolean(card.assignedUser),
          userUsedCount,
          remainingUsesForUser: Math.min(remainingTotal, remainingForUser),
          eligibleByTier,
        };
      })
      .filter((c) => c.remainingUsesForUser > 0);

    return res.status(200).json({ success: true, loyalty, cards });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to compute loyalty tier' });
  }
};

// POST /api/growth/corporate
const createCorporateAccount = async (req, res) => {
  try {
    const account = await CorporateAccount.create({
      ...req.body,
      ownerUser: req.user._id,
      status: 'Pending',
    });
    return res.status(201).json({ success: true, corporateAccount: account });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to create corporate account request' });
  }
};

// GET /api/growth/corporate/me
const getMyCorporateAccounts = async (req, res) => {
  try {
    const accounts = await CorporateAccount.find({ ownerUser: req.user._id }).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, corporateAccounts: accounts });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch corporate accounts' });
  }
};

// POST /api/growth/campaigns/validate
const validateCampaignCode = async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const subtotalInr = Number(req.body?.subtotalInr || 0);
    const totalDays = Number(req.body?.totalDays || 1);
    const vehicleCategory = String(req.body?.vehicleCategory || '');
    const selectedAddOns = Array.isArray(req.body?.addOns) ? req.body.addOns : [];

    const card = await LoyaltyCard.findOne({ code });
    if (card) {
      const [loyalty, userRedemptionCount] = await Promise.all([
        getUserLoyaltyProfile(req.user._id),
        LoyaltyRedemption.countDocuments({
          card: card._id,
          user: req.user._id,
          status: { $in: ['Reserved', 'Redeemed'] },
        }),
      ]);
      const evaluation = evaluateLoyaltyCardDiscount({
        card,
        userId: req.user._id,
        userTier: loyalty.tier,
        subtotalInr,
        totalDays,
        vehicleCategory,
        selectedAddOns,
        userRedemptionCount,
      });
      if (!evaluation.valid) {
        return res
          .status(evaluation.statusCode || 400)
          .json({ success: false, message: evaluation.reason });
      }
      return res.status(200).json({ success: true, source: 'loyalty_card', ...evaluation });
    }

    const campaign = await Campaign.findOne({ code });
    if (!campaign) {
      return res.status(404).json({ success: false, message: 'Loyalty card or promo code not found' });
    }
    const evaluation = evaluateCampaignDiscount(campaign, subtotalInr);
    if (!evaluation.valid) {
      return res.status(400).json({ success: false, message: evaluation.reason });
    }
    return res.status(200).json({ success: true, source: 'campaign', ...evaluation });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to validate code' });
  }
};

// Admin: GET /api/growth/admin/reviews
const getAdminReviews = async (req, res) => {
  try {
    const filter = req.query.status && req.query.status !== 'All' ? { status: req.query.status } : {};
    const reviews = await Review.find(filter)
      .populate('user', 'name email')
      .populate('vehicle', 'name brand model')
      .sort({ createdAt: -1 })
      .limit(100);
    return res.status(200).json({ success: true, count: reviews.length, reviews });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load reviews' });
  }
};

// Admin: PATCH /api/growth/admin/reviews/:id
const moderateAdminReview = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }
    const before = { status: review.status };
    review.status = req.body.status;
    review.moderationNote = req.body.moderationNote || '';
    review.moderatedBy = req.user._id;
    review.moderatedAt = new Date();
    await review.save();

    await recordAuditLog({
      req,
      action: 'REVIEW_MODERATED',
      entityType: 'Review',
      entityId: review._id.toString(),
      before,
      after: { status: review.status, moderationNote: review.moderationNote },
    });

    return res.status(200).json({ success: true, review });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to moderate review' });
  }
};

// Admin: PATCH /api/growth/admin/corporate/:id
const moderateCorporateAccount = async (req, res) => {
  try {
    const account = await CorporateAccount.findById(req.params.id);
    if (!account) {
      return res.status(404).json({ success: false, message: 'Corporate account not found' });
    }
    const before = { status: account.status, creditLimitInr: account.creditLimitInr };
    account.status = req.body.status;
    if (req.body.creditLimitInr !== undefined) {
      account.creditLimitInr = req.body.creditLimitInr;
    }
    account.approvedBy = req.user._id;
    account.approvedAt = new Date();
    await account.save();

    await recordAuditLog({
      req,
      action: 'CORPORATE_ACCOUNT_UPDATED',
      entityType: 'CorporateAccount',
      entityId: account._id.toString(),
      before,
      after: { status: account.status, creditLimitInr: account.creditLimitInr },
    });

    return res.status(200).json({ success: true, corporateAccount: account });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update corporate account' });
  }
};

// Admin: POST /api/growth/admin/campaigns
const createAdminCampaign = async (req, res) => {
  try {
    const campaign = await Campaign.create({
      ...req.body,
      code: String(req.body.code).trim().toUpperCase(),
      createdBy: req.user._id,
    });
    await recordAuditLog({
      req,
      action: 'CAMPAIGN_CREATED',
      entityType: 'Campaign',
      entityId: campaign._id.toString(),
      after: { code: campaign.code, discountType: campaign.discountType, value: campaign.value },
    });
    return res.status(201).json({ success: true, campaign });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'Campaign code already exists' });
    }
    return res.status(500).json({ success: false, message: 'Failed to create campaign' });
  }
};

// Admin: POST /api/growth/admin/transfers
const createBranchTransfer = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.body.vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }
    const transfer = await BranchTransfer.create({
      vehicle: vehicle._id,
      fromBranch: req.body.fromBranch,
      toBranch: req.body.toBranch,
      scheduledAt: new Date(req.body.scheduledAt),
      notes: req.body.notes || '',
      createdBy: req.user._id,
    });
    await recordAuditLog({
      req,
      action: 'BRANCH_TRANSFER_SCHEDULED',
      entityType: 'BranchTransfer',
      entityId: transfer._id.toString(),
      after: { vehicleId: vehicle._id.toString(), toBranch: transfer.toBranch },
    });
    return res.status(201).json({ success: true, transfer });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to schedule branch transfer' });
  }
};

// Admin: PATCH /api/growth/admin/transfers/:id
const updateBranchTransfer = async (req, res) => {
  try {
    const transfer = await BranchTransfer.findById(req.params.id);
    if (!transfer) {
      return res.status(404).json({ success: false, message: 'Branch transfer not found' });
    }
    const before = { status: transfer.status };
    transfer.status = req.body.status;
    await transfer.save();

    if (transfer.status === 'Completed') {
      await Vehicle.updateOne(
        { _id: transfer.vehicle },
        { $set: { location: transfer.toBranch }, $addToSet: { locations: transfer.toBranch } }
      );
    }

    await recordAuditLog({
      req,
      action: 'BRANCH_TRANSFER_UPDATED',
      entityType: 'BranchTransfer',
      entityId: transfer._id.toString(),
      before,
      after: { status: transfer.status, toBranch: transfer.toBranch },
    });

    return res.status(200).json({ success: true, transfer });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update branch transfer' });
  }
};

// Admin: POST /api/growth/admin/telemetry
const ingestTelemetry = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.body.vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }
    const telemetry = await VehicleTelemetry.create({
      vehicle: vehicle._id,
      lat: req.body.lat,
      lng: req.body.lng,
      odometerKm: req.body.odometerKm,
      fuelOrBatteryPercent: req.body.fuelOrBatteryPercent,
      speedKmh: req.body.speedKmh || 0,
    });
    return res.status(201).json({ success: true, telemetry });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to record telemetry' });
  }
};

// Admin: GET /api/growth/admin/telemetry/:id
const getVehicleTelemetry = async (req, res) => {
  try {
    const records = await VehicleTelemetry.find({ vehicle: req.params.id })
      .sort({ recordedAt: -1 })
      .limit(25);
    return res.status(200).json({ success: true, count: records.length, telemetry: records });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load telemetry' });
  }
};

// Admin: GET /api/growth/admin/loyalty/overview
const getAdminLoyaltyOverview = async (req, res) => {
  try {
    const [cards, redemptions, customers, paymentAgg, bookingAgg] = await Promise.all([
      LoyaltyCard.find({})
        .populate('assignedUser', 'name email')
        .populate('issuedBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      LoyaltyRedemption.find({})
        .populate('user', 'name email')
        .populate('booking', 'status totalPrice pickupDate')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      User.find({ role: 'customer', isActive: true })
        .select('name email phone createdAt')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Payment.aggregate([
        { $match: { status: { $in: ['Captured', 'PartiallyRefunded', 'Refunded'] } } },
        {
          $group: {
            _id: '$user',
            netSpend: {
              $sum: {
                $max: [0, { $subtract: ['$amount', { $ifNull: ['$refundedAmount', 0] }] }],
              },
            },
          },
        },
      ]),
      Booking.aggregate([
        { $match: { status: 'Completed' } },
        { $group: { _id: '$user', completedTrips: { $sum: 1 } } },
      ]),
    ]);

    const spendByUser = new Map(paymentAgg.map((p) => [String(p._id), p.netSpend || 0]));
    const tripsByUser = new Map(bookingAgg.map((b) => [String(b._id), b.completedTrips || 0]));

    const members = customers.map((u) => {
      const profile = computeLoyaltyProfile({
        lifetimeSpendInr: spendByUser.get(String(u._id)) || 0,
        completedTrips: tripsByUser.get(String(u._id)) || 0,
      });
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        ...profile,
      };
    });

    const totalDiscountInr = redemptions
      .filter((r) => r.status !== 'Released')
      .reduce((sum, r) => sum + (Number(r.discountInr) || 0), 0);

    const stats = {
      totalCards: cards.length,
      activeCards: cards.filter((c) => c.status === 'Active' && new Date(c.expiresAt) > new Date()).length,
      totalRedemptions: redemptions.filter((r) => r.status !== 'Released').length,
      totalDiscountInr,
    };

    return res.status(200).json({ success: true, stats, cards, redemptions, members });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load loyalty overview' });
  }
};

// Admin: POST /api/growth/admin/loyalty/cards
const issueAdminLoyaltyCard = async (req, res) => {
  try {
    const payload = { ...req.body };
    let assignedUserId = null;

    if (payload.assignedUserEmail) {
      const targetUser = await User.findOne({
        email: String(payload.assignedUserEmail).trim().toLowerCase(),
      }).select('_id name email');
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: `No customer account found for ${payload.assignedUserEmail}`,
        });
      }
      assignedUserId = targetUser._id;
    }
    delete payload.assignedUserEmail;

    const generatedCode =
      payload.code && payload.code.trim()
        ? payload.code.trim().toUpperCase()
        : `AS-${payload.minTier.slice(0, 3).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const card = await LoyaltyCard.create({
      ...payload,
      code: generatedCode,
      assignedUser: assignedUserId,
      freeAddonId: payload.rewardType === 'free_addon' ? payload.freeAddonId : null,
      value: payload.rewardType === 'free_addon' ? 0 : payload.value,
      issuedBy: req.user._id,
      status: 'Active',
    });

    await recordAuditLog({
      req,
      action: 'LOYALTY_CARD_ISSUED',
      entityType: 'LoyaltyCard',
      entityId: card._id.toString(),
      after: card,
    });

    const populated = await LoyaltyCard.findById(card._id)
      .populate('assignedUser', 'name email')
      .populate('issuedBy', 'name email');

    return res.status(201).json({ success: true, card: populated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'Loyalty card code already exists' });
    }
    return res.status(500).json({ success: false, message: 'Failed to issue loyalty card' });
  }
};

// Admin: PATCH /api/growth/admin/loyalty/cards/:id
const updateAdminLoyaltyCard = async (req, res) => {
  try {
    const card = await LoyaltyCard.findById(req.params.id);
    if (!card) {
      return res.status(404).json({ success: false, message: 'Loyalty card not found' });
    }
    const before = {
      status: card.status,
      expiresAt: card.expiresAt,
      maxUsesTotal: card.maxUsesTotal,
    };

    if (req.body.status !== undefined) card.status = req.body.status;
    if (req.body.expiresAt !== undefined) card.expiresAt = req.body.expiresAt;
    if (req.body.maxUsesTotal !== undefined) card.maxUsesTotal = req.body.maxUsesTotal;
    if (req.body.notes !== undefined) card.notes = req.body.notes;

    await card.save();
    await recordAuditLog({
      req,
      action: 'LOYALTY_CARD_UPDATED',
      entityType: 'LoyaltyCard',
      entityId: card._id.toString(),
      before,
      after: {
        status: card.status,
        expiresAt: card.expiresAt,
        maxUsesTotal: card.maxUsesTotal,
      },
    });

    const populated = await LoyaltyCard.findById(card._id)
      .populate('assignedUser', 'name email')
      .populate('issuedBy', 'name email');

    return res.status(200).json({ success: true, card: populated });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update loyalty card' });
  }
};

// Public: POST /api/growth/newsletter
const subscribeNewsletter = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    await NewsletterSubscriber.findOneAndUpdate(
      { email },
      { $setOnInsert: { email, source: 'footer' } },
      { upsert: true, returnDocument: 'after' }
    );
    return res.status(201).json({
      success: true,
      message: 'Subscribed to AutoSphere updates!',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to subscribe' });
  }
};

module.exports = {
  getApprovedReviews,
  createReview,
  getMyLoyaltyProfile,
  createCorporateAccount,
  getMyCorporateAccounts,
  validateCampaignCode,
  getAdminReviews,
  moderateAdminReview,
  moderateCorporateAccount,
  createAdminCampaign,
  createBranchTransfer,
  updateBranchTransfer,
  ingestTelemetry,
  getVehicleTelemetry,
  getAdminLoyaltyOverview,
  issueAdminLoyaltyCard,
  updateAdminLoyaltyCard,
  subscribeNewsletter,
};
