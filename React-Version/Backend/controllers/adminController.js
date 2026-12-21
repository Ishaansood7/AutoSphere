const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const User = require('../models/User');
const Contact = require('../models/Contact');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const AuditLog = require('../models/AuditLog');
const KycDocument = require('../models/KycDocument');
const { recordAuditLog } = require('../services/auditService');
const { storeUploadedImage } = require('../services/storageService');
const { decryptBuffer } = require('../services/kycService');

const ALLOWED_ROLES = ['customer', 'admin'];
const ALLOWED_USER_PATCH_FIELDS = ['isActive', 'role'];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query = {}, defaultLimit = 25, maxLimit = 100) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

function toSafeAdminUser(userDoc, bookingCount = 0) {
  const u = typeof userDoc.toObject === 'function' ? userDoc.toObject() : userDoc;
  return {
    _id: u._id,
    id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    emailVerified: Boolean(u.emailVerified),
    tokenVersion: u.tokenVersion ?? 0,
    bookingCount,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

// GET /api/admin/stats
const getAdminStats = async (req, res) => {
  try {
    const now = new Date();
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      fleetStatusAgg,
      activeBookingsVehicleIds,
      bookingStatusAgg,
      upcoming7Days,
      userAgg,
      contactAgg,
      paymentAgg,
      recentBookings,
      recentAuditLogs,
    ] = await Promise.all([
      Vehicle.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Booking.distinct('vehicle', { status: 'Active' }),
      Booking.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Booking.countDocuments({
        status: { $in: ['Pending', 'Confirmed'] },
        pickupDate: { $gte: now, $lte: inSevenDays },
      }),
      User.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            active: { $sum: { $cond: ['$isActive', 1, 0] } },
            inactive: { $sum: { $cond: ['$isActive', 0, 1] } },
            admins: { $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] } },
            verified: { $sum: { $cond: ['$emailVerified', 1, 0] } },
          },
        },
      ]),
      Contact.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Payment.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            capturedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Captured'] }, 1, 0] },
            },
            partiallyRefundedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'PartiallyRefunded'] }, 1, 0] },
            },
            refundedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, 1, 0] },
            },
            failedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Failed'] }, 1, 0] },
            },
            grossRevenueInr: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Captured', 'PartiallyRefunded', 'Refunded']] },
                  '$amount',
                  0,
                ],
              },
            },
            refundedInr: {
              $sum: { $ifNull: ['$refundedAmount', 0] },
            },
          },
        },
      ]),
      Booking.find()
        .populate('user', 'name email')
        .populate('vehicle', 'name brand model registrationNumber')
        .sort({ createdAt: -1 })
        .limit(5),
      AuditLog.find()
        .populate('actor', 'name email')
        .sort({ createdAt: -1 })
        .limit(5),
    ]);

    const fleetMap = new Map(fleetStatusAgg.map((row) => [row._id, row.count]));
    const availableCount = fleetMap.get('Available') || 0;
    const maintenanceCount = fleetMap.get('Maintenance') || 0;
    const retiredCount = fleetMap.get('Retired') || 0;

    const bookingMap = new Map(bookingStatusAgg.map((row) => [row._id, row.count]));
    const pendingBookings = bookingMap.get('Pending') || 0;
    const confirmedBookings = bookingMap.get('Confirmed') || 0;
    const activeBookings = bookingMap.get('Active') || 0;
    const completedBookings = bookingMap.get('Completed') || 0;
    const cancelledBookings = bookingMap.get('Cancelled') || 0;

    const userStats = userAgg[0] || {
      total: 0,
      active: 0,
      inactive: 0,
      admins: 0,
      verified: 0,
    };

    const contactMap = new Map(contactAgg.map((row) => [row._id, row.count]));
    const newMessages = contactMap.get('New') || 0;
    const readMessages = contactMap.get('Read') || 0;
    const inProgressMessages = contactMap.get('InProgress') || 0;
    const resolvedMessages = contactMap.get('Resolved') || 0;
    const closedMessages = contactMap.get('Closed') || 0;
    const totalMessages = newMessages + readMessages + inProgressMessages + resolvedMessages + closedMessages;

    const paymentStats = paymentAgg[0] || {
      total: 0,
      capturedCount: 0,
      partiallyRefundedCount: 0,
      refundedCount: 0,
      failedCount: 0,
      grossRevenueInr: 0,
      refundedInr: 0,
    };
    const netRevenueInr = Math.max(0, paymentStats.grossRevenueInr - paymentStats.refundedInr);

    return res.status(200).json({
      success: true,
      stats: {
        currency: 'INR',
        fleet: {
          total: availableCount + maintenanceCount + retiredCount,
          available: availableCount,
          maintenance: maintenanceCount,
          retired: retiredCount,
          currentlyOnTrip: activeBookingsVehicleIds.length,
        },
        bookings: {
          total: pendingBookings + confirmedBookings + activeBookings + completedBookings + cancelledBookings,
          pending: pendingBookings,
          confirmed: confirmedBookings,
          active: activeBookings,
          completed: completedBookings,
          cancelled: cancelledBookings,
          upcoming7Days,
        },
        users: {
          total: userStats.total,
          active: userStats.active,
          inactive: userStats.inactive,
          admins: userStats.admins,
          verified: userStats.verified,
        },
        messages: {
          total: totalMessages,
          newCount: newMessages,
          readCount: readMessages,
          inProgressCount: inProgressMessages,
          resolvedCount: resolvedMessages,
          closedCount: closedMessages,
          openCount: newMessages + readMessages + inProgressMessages,
        },
        payments: {
          total: paymentStats.total,
          capturedCount: paymentStats.capturedCount,
          partiallyRefundedCount: paymentStats.partiallyRefundedCount,
          refundedCount: paymentStats.refundedCount,
          failedCount: paymentStats.failedCount,
          grossRevenueInr: paymentStats.grossRevenueInr,
          refundedInr: paymentStats.refundedInr,
          netRevenueInr,
        },
        recentBookings,
        recentAuditLogs,
      },
    });
  } catch (err) {
    console.error('getAdminStats error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load admin dashboard statistics',
    });
  }
};

// GET /api/admin/bookings
const getAdminBookings = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 100);
    const filter = {};

    const status = String(req.query.status || '').trim();
    if (status && status !== 'All') {
      filter.status = status;
    }

    const paymentStatus = String(req.query.paymentStatus || '').trim();
    if (paymentStatus && paymentStatus !== 'All') {
      filter.paymentStatus = paymentStatus;
    }

    if (req.query.from) {
      const fromDate = new Date(String(req.query.from));
      if (!Number.isNaN(fromDate.getTime())) {
        filter.returnDate = { $gte: fromDate };
      }
    }

    if (req.query.to) {
      const toDate = new Date(String(req.query.to));
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setUTCHours(23, 59, 59, 999);
        filter.pickupDate = { $lte: toDate };
      }
    }

    const q = String(req.query.q || '').trim();
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      const [matchingUsers, matchingVehicles] = await Promise.all([
        User.find({ $or: [{ name: regex }, { email: regex }, { phone: regex }] }).select('_id'),
        Vehicle.find({
          $or: [{ name: regex }, { brand: regex }, { model: regex }, { registrationNumber: regex }],
        }).select('_id'),
      ]);

      const orConditions = [
        { pickupLocation: regex },
        { dropoffLocation: regex },
      ];
      if (mongoose.Types.ObjectId.isValid(q)) {
        orConditions.push({ _id: new mongoose.Types.ObjectId(q) });
      }
      if (matchingUsers.length > 0) {
        orConditions.push({ user: { $in: matchingUsers.map((u) => u._id) } });
      }
      if (matchingVehicles.length > 0) {
        orConditions.push({ vehicle: { $in: matchingVehicles.map((v) => v._id) } });
      }
      filter.$or = orConditions;
    }

    const [total, bookings] = await Promise.all([
      Booking.countDocuments(filter),
      Booking.find(filter)
        .populate('user', 'name email phone role')
        .populate('vehicle', 'name brand model registrationNumber pricePerDay image location status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const bookingIds = bookings.map((b) => b._id);
    const payments = bookingIds.length
      ? await Payment.find({ booking: { $in: bookingIds } })
          .sort({ createdAt: -1 })
      : [];

    const paymentByBooking = new Map();
    for (const p of payments) {
      const key = p.booking.toString();
      if (!paymentByBooking.has(key)) {
        paymentByBooking.set(key, p.toSafeJSON());
      }
    }

    const enrichedBookings = bookings.map((booking) => {
      const obj = booking.toObject();
      return {
        ...obj,
        payment: paymentByBooking.get(booking._id.toString()) || null,
      };
    });

    return res.status(200).json({
      success: true,
      count: enrichedBookings.length,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      bookings: enrichedBookings,
    });
  } catch (err) {
    console.error('getAdminBookings error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load admin bookings',
    });
  }
};

// GET /api/admin/users
const getAdminUsers = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 100);
    const filter = {};

    const q = String(req.query.q || '').trim();
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    const role = String(req.query.role || '').trim();
    if (role && ALLOWED_ROLES.includes(role)) {
      filter.role = role;
    }

    if (req.query.isActive === 'true' || req.query.isActive === 'false') {
      filter.isActive = req.query.isActive === 'true';
    }

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select('-password -emailVerificationTokenHash -resetPasswordTokenHash')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    const userIds = users.map((u) => u._id);
    const bookingCounts = userIds.length
      ? await Booking.aggregate([
          { $match: { user: { $in: userIds } } },
          { $group: { _id: '$user', count: { $sum: 1 } } },
        ])
      : [];

    const countMap = new Map(bookingCounts.map((row) => [row._id.toString(), row.count]));

    return res.status(200).json({
      success: true,
      count: users.length,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      users: users.map((u) => toSafeAdminUser(u, countMap.get(u._id.toString()) || 0)),
    });
  } catch (err) {
    console.error('getAdminUsers error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load users',
    });
  }
};

// PATCH /api/admin/users/:id
const updateAdminUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID',
      });
    }

    const body = req.body || {};
    const bodyKeys = Object.keys(body);
    const unknownFields = bodyKeys.filter((k) => !ALLOWED_USER_PATCH_FIELDS.includes(k));
    if (unknownFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Unsupported fields in update payload: ${unknownFields.join(', ')}`,
      });
    }

    const hasIsActive = Object.prototype.hasOwnProperty.call(body, 'isActive');
    const hasRole = Object.prototype.hasOwnProperty.call(body, 'role');
    if (!hasIsActive && !hasRole) {
      return res.status(400).json({
        success: false,
        message: 'Provide isActive or role to update',
      });
    }

    if (hasIsActive && typeof body.isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'isActive must be a boolean',
      });
    }

    if (hasRole && !ALLOWED_ROLES.includes(body.role)) {
      return res.status(400).json({
        success: false,
        message: `role must be one of: ${ALLOWED_ROLES.join(', ')}`,
      });
    }

    const targetUser = await User.findById(id).select(
      '-password -emailVerificationTokenHash -resetPasswordTokenHash'
    );
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const isSelf = targetUser._id.toString() === req.user._id.toString();
    if (isSelf && ((hasIsActive && body.isActive === false) || (hasRole && body.role !== 'admin'))) {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot deactivate or demote their own account',
        code: 'CANNOT_MODIFY_SELF',
      });
    }

    const before = {
      isActive: targetUser.isActive,
      role: targetUser.role,
      tokenVersion: targetUser.tokenVersion ?? 0,
    };

    let revokeSessions = false;
    if (hasIsActive && body.isActive !== targetUser.isActive) {
      targetUser.isActive = body.isActive;
      if (body.isActive === false) {
        revokeSessions = true;
      }
    }

    if (hasRole && body.role !== targetUser.role) {
      targetUser.role = body.role;
      revokeSessions = true;
    }

    if (revokeSessions) {
      targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
    }

    await targetUser.save();

    await recordAuditLog({
      req,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: targetUser._id.toString(),
      before,
      after: {
        isActive: targetUser.isActive,
        role: targetUser.role,
        tokenVersion: targetUser.tokenVersion ?? 0,
      },
    });

    const bookingCount = await Booking.countDocuments({ user: targetUser._id });

    return res.status(200).json({
      success: true,
      message: 'User account updated',
      user: toSafeAdminUser(targetUser, bookingCount),
    });
  } catch (err) {
    console.error('updateAdminUser error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update user',
    });
  }
};

// GET /api/admin/payments
const getAdminPayments = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 100);
    const filter = {};

    const status = String(req.query.status || '').trim();
    if (status && status !== 'All') {
      filter.status = status;
    }

    const mode = String(req.query.mode || '').trim();
    if (mode && (mode === 'test' || mode === 'live')) {
      filter.mode = mode;
    }

    const q = String(req.query.q || '').trim();
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      const matchingUsers = await User.find({
        $or: [{ name: regex }, { email: regex }],
      }).select('_id');

      const orConditions = [{ orderId: regex }, { paymentId: regex }];
      if (mongoose.Types.ObjectId.isValid(q)) {
        const oid = new mongoose.Types.ObjectId(q);
        orConditions.push({ _id: oid }, { booking: oid });
      }
      if (matchingUsers.length > 0) {
        orConditions.push({ user: { $in: matchingUsers.map((u) => u._id) } });
      }
      filter.$or = orConditions;
    }

    const [total, payments, summaryAgg, mismatchedCount] = await Promise.all([
      Payment.countDocuments(filter),
      Payment.find(filter)
        .populate('user', 'name email phone')
        .populate({
          path: 'booking',
          select: 'pickupDate returnDate totalDays totalPrice status paymentStatus pickupLocation vehicle',
          populate: { path: 'vehicle', select: 'name brand model registrationNumber' },
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Payment.aggregate([
        {
          $group: {
            _id: null,
            totalPayments: { $sum: 1 },
            capturedTotalInr: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Captured', 'PartiallyRefunded', 'Refunded']] },
                  '$amount',
                  0,
                ],
              },
            },
            refundedTotalInr: {
              $sum: { $ifNull: ['$refundedAmount', 0] },
            },
            capturedCount: { $sum: { $cond: [{ $eq: ['$status', 'Captured'] }, 1, 0] } },
            partiallyRefundedCount: { $sum: { $cond: [{ $eq: ['$status', 'PartiallyRefunded'] }, 1, 0] } },
            refundedCount: { $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, 1, 0] } },
            failedCount: { $sum: { $cond: [{ $eq: ['$status', 'Failed'] }, 1, 0] } },
            pendingCount: { $sum: { $cond: [{ $in: ['$status', ['Created', 'Authorized']] }, 1, 0] } },
          },
        },
      ]),
      Payment.aggregate([
        { $match: { status: 'Captured' } },
        {
          $lookup: {
            from: 'bookings',
            localField: 'booking',
            foreignField: '_id',
            as: 'bookingDoc',
          },
        },
        { $unwind: '$bookingDoc' },
        {
          $match: {
            $or: [
              { 'bookingDoc.paymentStatus': { $ne: 'Paid' } },
              { 'bookingDoc.status': 'Pending' },
            ],
          },
        },
        { $count: 'count' },
      ]),
    ]);

    const paymentIds = payments.map((p) => p._id);
    const invoices = paymentIds.length
      ? await Invoice.find({ payment: { $in: paymentIds } }).select('_id invoiceNumber status payment')
      : [];
    const invoiceMap = new Map(invoices.map((inv) => [inv.payment.toString(), inv]));

    const agg = summaryAgg[0] || {
      totalPayments: 0,
      capturedTotalInr: 0,
      refundedTotalInr: 0,
      capturedCount: 0,
      partiallyRefundedCount: 0,
      refundedCount: 0,
      failedCount: 0,
      pendingCount: 0,
    };
    const netCapturedInr = Math.max(0, agg.capturedTotalInr - agg.refundedTotalInr);

    return res.status(200).json({
      success: true,
      count: payments.length,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      reconciliation: {
        currency: 'INR',
        totalPayments: agg.totalPayments,
        capturedTotalInr: agg.capturedTotalInr,
        refundedTotalInr: agg.refundedTotalInr,
        netCapturedInr,
        capturedCount: agg.capturedCount,
        partiallyRefundedCount: agg.partiallyRefundedCount,
        refundedCount: agg.refundedCount,
        failedCount: agg.failedCount,
        pendingCount: agg.pendingCount,
        mismatchedBookingsCount: mismatchedCount[0]?.count || 0,
      },
      payments: payments.map((p) => ({
        ...p.toSafeJSON(),
        _id: p._id,
        user: p.user,
        booking: p.booking,
        invoice: invoiceMap.get(p._id.toString()) || null,
      })),
    });
  } catch (err) {
    console.error('getAdminPayments error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load admin payments',
    });
  }
};

// GET /api/admin/audit-logs
const getAuditLogs = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 30, 100);
    const filter = {};

    const entityType = String(req.query.entityType || '').trim();
    if (entityType && entityType !== 'All') {
      filter.entityType = entityType;
    }

    const action = String(req.query.action || '').trim();
    if (action && action !== 'All') {
      filter.action = action;
    }

    const entityId = String(req.query.entityId || '').trim();
    if (entityId) {
      filter.entityId = entityId;
    }

    const [total, logs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .populate('actor', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      count: logs.length,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      logs,
    });
  } catch (err) {
    console.error('getAuditLogs error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch audit logs',
    });
  }
};

// POST /api/admin/uploads
const uploadImage = async (req, res) => {
  try {
    const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'No image file provided. Use multipart field "image".',
        code: 'NO_FILE_PROVIDED',
      });
    }

    const scope = req.body?.scope === 'private' ? 'private' : 'fleet';
    const asset = await storeUploadedImage({
      buffer: file.buffer,
      originalName: file.originalname,
      uploadedBy: req.user._id,
      scope,
    });

    await recordAuditLog({
      req,
      action: 'MEDIA_UPLOADED',
      entityType: 'MediaAsset',
      entityId: asset.id,
      before: null,
      after: {
        key: asset.key,
        scope: asset.scope,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        sha256: asset.sha256,
        metadataStripped: asset.metadataStripped,
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Image uploaded and sanitized',
      asset,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Image upload failed',
      code: err.code || 'UPLOAD_ERROR',
    });
  }
};

// GET /api/admin/kyc
const getAdminKyc = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 100);
    const filter = {};
    const status = String(req.query.status || '').trim();
    if (status && status !== 'All') {
      filter.status = status;
    }

    const [total, documents] = await Promise.all([
      KycDocument.countDocuments(filter),
      KycDocument.find(filter)
        .populate('user', 'name email phone isActive')
        .populate('reviewedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.status(200).json({
      success: true,
      count: documents.length,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      documents: documents.map((d) => ({
        ...d.toSafeJSON(),
        user: d.user,
        reviewedBy: d.reviewedBy,
      })),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load KYC submissions',
    });
  }
};

// GET /api/admin/kyc/:id/document — decrypts private KYC image in memory and logs access
const getAdminKycDocument = async (req, res) => {
  try {
    const doc = await KycDocument.findById(req.params.id).select('+encryptedPayload');
    if (!doc) {
      return res.status(404).json({ success: false, message: 'KYC record not found' });
    }

    const plainBuffer = decryptBuffer(doc.encryptedPayload);

    await recordAuditLog({
      req,
      action: 'KYC_DOCUMENT_VIEWED',
      entityType: 'KycDocument',
      entityId: doc._id.toString(),
      before: null,
      after: { documentType: doc.documentType, status: doc.status },
    });

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Length', plainBuffer.length);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(plainBuffer);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to read KYC document',
      code: err.code || 'KYC_READ_ERROR',
    });
  }
};

// PATCH /api/admin/kyc/:id — verify or reject a KYC submission
const reviewAdminKyc = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body || {};
    if (!['Verified', 'Rejected'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be Verified or Rejected',
      });
    }

    const doc = await KycDocument.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'KYC record not found' });
    }
    if (doc.status === 'Purged') {
      return res.status(400).json({ success: false, message: 'Purged KYC records cannot be reviewed' });
    }

    const before = { status: doc.status, rejectionReason: doc.rejectionReason };
    doc.status = status;
    doc.rejectionReason = status === 'Rejected' ? String(rejectionReason || 'Document unreadable or invalid').trim() : '';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    await doc.save();

    await recordAuditLog({
      req,
      action: 'KYC_REVIEWED',
      entityType: 'KycDocument',
      entityId: doc._id.toString(),
      before,
      after: { status: doc.status, rejectionReason: doc.rejectionReason },
    });

    return res.status(200).json({
      success: true,
      message: `KYC record marked ${status}`,
      document: doc.toSafeJSON(),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to update KYC status',
    });
  }
};

const { initiateDepositRefundForBooking } = require('../services/depositSettlementService');
const { sendSettlementSummaryEmail } = require('../services/emailService');
const DamageReport = require('../models/DamageReport');

// PATCH /api/admin/bookings/:id/settlement
const settleAdminBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const odometerStartKm =
      req.body?.odometerStartKm !== undefined && req.body?.odometerStartKm !== null
        ? Math.max(0, Math.round(Number(req.body.odometerStartKm)))
        : null;
    const odometerEndKm =
      req.body?.odometerEndKm !== undefined && req.body?.odometerEndKm !== null
        ? Math.max(0, Math.round(Number(req.body.odometerEndKm)))
        : null;

    if (odometerStartKm !== null && odometerEndKm !== null && odometerEndKm < odometerStartKm) {
      return res.status(400).json({
        success: false,
        message: 'Ending odometer reading cannot be less than starting odometer reading',
      });
    }

    const actualDistanceKm =
      odometerStartKm !== null && odometerEndKm !== null
        ? Math.max(0, odometerEndKm - odometerStartKm)
        : 0;
    const allowedDistanceKm = Math.max(
      0,
      Math.round(Number(booking.priceBreakdown?.allowedTotalKm ?? booking.totalDays * 250))
    );
    const extraKmRateInr = Math.max(
      0,
      Math.round(Number(booking.priceBreakdown?.extraKmChargeInr ?? booking.vehicle?.extraKmChargeInr ?? 12))
    );
    const extraKm = Math.max(0, actualDistanceKm - allowedDistanceKm);
    const extraKmFee = extraKm * extraKmRateInr;

    const lateFee = Math.max(0, Math.round(Number(req.body?.lateFee || 0)));
    const fuelFee = Math.max(0, Math.round(Number(req.body?.fuelFee || 0)));
    const requestedDamageFee = Math.max(0, Math.round(Number(req.body?.damageFee || 0)));
    const tollOrFineFee = Math.max(0, Math.round(Number(req.body?.tollOrFineFee || 0)));

    const damageReport = await DamageReport.findOne({ booking: booking._id }).lean();
    const reportDamageItems = damageReport
      ? [
          ...(damageReport.qcItems || [])
            .filter((i) => i.qcStatus === 'Failed')
            .map((i) => ({
              label: i.label,
              reason: i.reason,
              repairCostInr: i.repairCostInr || 0,
              beforeUrl: i.beforeUrl || '',
              afterUrl: i.afterUrl || '',
            })),
          ...(damageReport.otherDamages || []).map((o) => ({
            label: o.label,
            reason: o.reason,
            repairCostInr: o.repairCostInr || 0,
            beforeUrl: '',
            afterUrl: o.photoUrl || '',
          })),
        ]
      : booking.settlement?.damageItems || [];

    const hasDamagePhotos = reportDamageItems.some((d) => String(d.afterUrl || '').trim().length > 0);
    if (requestedDamageFee > 0 && !hasDamagePhotos) {
      return res.status(400).json({
        success: false,
        code: 'DAMAGE_PHOTO_REQUIRED',
        message: 'Admin cannot charge a damage fee without uploading damage photos in the QC Damage Report',
      });
    }

    const damageFee = damageReport ? damageReport.totalDamageCostInr : requestedDamageFee;
    const totalPendingCharges = extraKmFee + lateFee + fuelFee + damageFee + tollOrFineFee;

    const checklistInput = req.body?.inspectionChecklist || {};
    const inspectionChecklist = {
      exteriorClean: Boolean(checklistInput.exteriorClean),
      interiorClean: Boolean(checklistInput.interiorClean),
      tiresAndLightsOk: Boolean(checklistInput.tiresAndLightsOk),
      documentsAndKeysReturned: Boolean(checklistInput.documentsAndKeysReturned),
      fastagIntact: Boolean(checklistInput.fastagIntact),
    };
    const allChecklistChecked = Object.values(inspectionChecklist).every(Boolean);
    const inspectionPassed =
      req.body?.inspectionPassed !== undefined
        ? Boolean(req.body.inspectionPassed)
        : allChecklistChecked;

    const depositHeld =
      booking.depositStatus !== 'Uncollected' || booking.paymentStatus === 'Paid'
        ? Math.max(0, Math.round(Number(booking.priceBreakdown?.securityDeposit ?? 5000)))
        : 0;

    const before = booking.settlement || null;
    const now = new Date();
    const dueDeadlineAt =
      totalPendingCharges > 0 ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) : null;

    booking.settlement = {
      odometerStartKm,
      odometerEndKm,
      actualDistanceKm,
      allowedDistanceKm,
      extraKm,
      extraKmRateInr,
      extraKmFee,
      lateFee,
      fuelFee,
      damageFee,
      damageItems: reportDamageItems,
      tollOrFineFee,
      totalPendingCharges,
      inspectionPassed,
      inspectionChecklist,
      dueDeadlineAt,
      settlementPaymentStatus: totalPendingCharges > 0 ? 'Pending' : 'None',
      depositHeld,
      depositDeducted: 0,
      depositRefunded: totalPendingCharges === 0 && inspectionPassed ? depositHeld : 0,
      depositRefundStatus:
        totalPendingCharges === 0 && inspectionPassed ? 'ReadyToRefund' : 'PendingInspection',
      refundedAt: booking.settlement?.refundedAt || null,
      razorpayRefundId: booking.settlement?.razorpayRefundId || '',
      notes: String(req.body?.notes || '').trim().slice(0, 500),
      settledAt: now,
      settledBy: req.user._id,
    };
    booking.alerts = { ...(booking.alerts || {}), settlementSentAt: now };
    await booking.save();

    const userDoc = await User.findById(booking.user).select('name email').lean();
    if (userDoc?.email) {
      sendSettlementSummaryEmail({
        to: userDoc.email,
        name: userDoc.name,
        bookingId: booking._id,
        vehicleName: booking.vehicle?.name,
        totalPendingCharges,
        extraKm,
        extraKmFee,
        tollOrFineFee,
        fuelFee,
        lateFee,
        damageFee,
        dueDeadlineAt,
        depositHeld,
      }).catch(() => {});
    }

    await recordAuditLog({
      req,
      action: 'BOOKING_SETTLEMENT_UPDATED',
      entityType: 'Booking',
      entityId: booking._id.toString(),
      before,
      after: booking.settlement,
    });

    return res.status(200).json({
      success: true,
      booking,
      settlement: booking.settlement,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to settle booking deposit',
    });
  }
};

// POST /api/admin/bookings/:id/collect-balance
const collectAdminPickupBalance = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    const remaining = Math.round(Number(booking.priceBreakdown?.remainingRentalBalanceInr || 0));
    if (booking.balancePaymentStatus !== 'DueAtPickup' || remaining <= 0) {
      return res.status(400).json({
        success: false,
        message: 'No pickup balance is due for this booking',
      });
    }

    const method = req.body?.method || 'upi';
    const reference = String(req.body?.reference || '').trim();
    const before = {
      paymentStatus: booking.paymentStatus,
      balancePaymentStatus: booking.balancePaymentStatus,
    };

    booking.balancePaymentStatus = 'CollectedAtHub';
    booking.balanceCollectedAt = new Date();
    booking.balanceCollectionMethod = reference ? `${method}:${reference}` : method;
    booking.paymentStatus = 'Paid';
    await booking.save();

    await recordAuditLog({
      req,
      action: 'PICKUP_BALANCE_COLLECTED',
      entityType: 'Booking',
      entityId: booking._id.toString(),
      before,
      after: {
        paymentStatus: booking.paymentStatus,
        balancePaymentStatus: booking.balancePaymentStatus,
        balanceCollectionMethod: booking.balanceCollectionMethod,
        collectedAmountInr: remaining,
      },
    });

    return res.status(200).json({
      success: true,
      booking,
      collectedAmountInr: remaining,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to record pickup balance collection',
    });
  }
};

// POST /api/admin/bookings/:id/refund-deposit
const refundAdminDeposit = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (!booking.settlement) {
      return res.status(400).json({
        success: false,
        message: 'Complete return inspection & odometer settlement before refunding deposit',
      });
    }

    const s = booking.settlement;
    if (!s.inspectionPassed) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle must pass the return inspection checklist before initiating deposit refund',
      });
    }

    if (s.settlementPaymentStatus === 'Pending') {
      const isOverdue = s.dueDeadlineAt && new Date(s.dueDeadlineAt) <= new Date();
      if (!isOverdue && !req.body?.forceDeduct) {
        return res.status(400).json({
          success: false,
          message:
            'Customer still has pending return charges within the 7-day payment window. Deduct only after 7 days or enable forceDeduct.',
        });
      }
      const depositHeld = Math.max(0, Math.round(Number(s.depositHeld || 0)));
      const deducted = Math.min(depositHeld, Math.round(Number(s.totalPendingCharges || 0)));
      s.settlementPaymentStatus = 'DeductedFromDeposit';
      s.depositDeducted = deducted;
      s.depositRefunded = Math.max(0, depositHeld - deducted);
    }

    const result = await initiateDepositRefundForBooking({
      booking,
      actorId: req.user._id,
      reason: req.body?.notes || 'Admin initiated security deposit refund',
    });

    await recordAuditLog({
      req,
      action: 'BOOKING_DEPOSIT_REFUNDED',
      entityType: 'Booking',
      entityId: booking._id.toString(),
      after: {
        depositStatus: booking.depositStatus,
        settlement: booking.settlement,
        result,
      },
    });

    return res.status(200).json({
      success: true,
      booking,
      settlement: booking.settlement,
      refund: result,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to process security deposit refund',
    });
  }
};

// GET /api/admin/bookings/:id/evidence-pack
const getAdminBookingEvidencePack = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('user', 'name email phone consents deletedAt')
      .populate('vehicle', 'name brand model registrationNumber location pricePerDay deposit');

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const userId = booking.user?._id || booking.user;
    const [payments, invoices, kycDocs, auditTrail] = await Promise.all([
      Payment.find({ booking: booking._id }).sort({ createdAt: -1 }),
      Invoice.find({ booking: booking._id }).sort({ createdAt: -1 }),
      KycDocument.find({ user: userId }).sort({ createdAt: -1 }),
      AuditLog.find({ entityId: booking._id.toString() }).sort({ createdAt: 1 }).limit(100),
    ]);

    return res.status(200).json({
      success: true,
      evidencePack: {
        generatedAt: new Date().toISOString(),
        booking: {
          _id: booking._id,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
          pickupDate: booking.pickupDate,
          returnDate: booking.returnDate,
          pickupLocation: booking.pickupLocation,
          dropoffLocation: booking.dropoffLocation,
          totalPrice: booking.totalPrice,
          priceBreakdown: booking.priceBreakdown,
          agreementAcceptedAt: booking.agreementAcceptedAt,
          cancellation: booking.cancellation,
          settlement: booking.settlement,
        },
        customer: booking.user
          ? {
              _id: booking.user._id,
              name: booking.user.name,
              email: booking.user.email,
              phone: booking.user.phone,
              consents: booking.user.consents || [],
            }
          : null,
        vehicle: booking.vehicle || null,
        kycDocuments: kycDocs.map((d) => d.toSafeJSON()),
        payments: payments.map((p) => p.toSafeJSON()),
        invoices,
        auditTrail,
      },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Failed to assemble booking evidence pack',
    });
  }
};

module.exports = {
  getAdminStats,
  getAdminBookings,
  getAdminUsers,
  updateAdminUser,
  getAdminPayments,
  getAuditLogs,
  uploadImage,
  getAdminKyc,
  getAdminKycDocument,
  reviewAdminKyc,
  settleAdminBooking,
  collectAdminPickupBalance,
  refundAdminDeposit,
  getAdminBookingEvidencePack,
};
