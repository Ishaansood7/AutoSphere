const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');
const DamageReport = require('../models/DamageReport');
const { recordAuditLog } = require('../services/auditService');

// GET /api/bookings/:id/damage-report (Customer owner or Admin)
const getBookingDamageReport = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('vehicle', 'name brand model registrationNumber qcBaselinePhotos')
      .lean();
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (req.user.role !== 'admin' && String(booking.user) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you do not own this booking' });
    }

    const report = await DamageReport.findOne({ booking: booking._id })
      .populate('reviewedBy', 'name email')
      .lean();

    return res.status(200).json({
      success: true,
      vehicleBaselinePhotos: booking.vehicle?.qcBaselinePhotos || [],
      report: report || null,
      damageItems: booking.settlement?.damageItems || [],
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load damage report' });
  }
};

// POST /api/admin/bookings/:id/damage-report (Admin only)
const submitAdminDamageReport = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    const vehicle = await Vehicle.findById(booking.vehicle);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    const { qcItems = [], otherDamages = [], notes = '' } = req.body || {};

    for (const item of qcItems) {
      if (item.qcStatus === 'Failed') {
        if (!String(item.afterUrl || '').trim()) {
          return res.status(400).json({
            success: false,
            code: 'DAMAGE_PHOTO_REQUIRED',
            message: `Upload a current damage photo for failed QC item "${item.label}" before charging`,
          });
        }
        if (!String(item.reason || '').trim()) {
          return res.status(400).json({
            success: false,
            message: `Provide a reason for failed QC item "${item.label}"`,
          });
        }
      } else if (Number(item.repairCostInr || 0) > 0) {
        return res.status(400).json({
          success: false,
          code: 'DAMAGE_PHOTO_REQUIRED',
          message: `Cannot charge repair cost on "${item.label}" while marked QC Passed`,
        });
      }
    }

    const damageItems = [];
    for (const item of qcItems) {
      if (item.qcStatus === 'Failed') {
        damageItems.push({
          label: item.label,
          reason: item.reason,
          repairCostInr: Math.round(Number(item.repairCostInr || 0)),
          beforeUrl: item.beforeUrl || '',
          afterUrl: item.afterUrl,
        });
      }
    }
    for (const other of otherDamages) {
      damageItems.push({
        label: other.label,
        reason: other.reason,
        repairCostInr: Math.round(Number(other.repairCostInr || 0)),
        beforeUrl: '',
        afterUrl: other.photoUrl,
      });
    }

    const totalDamageCostInr = damageItems.reduce((sum, d) => sum + d.repairCostInr, 0);
    if (totalDamageCostInr > 0 && damageItems.every((d) => !String(d.afterUrl || '').trim())) {
      return res.status(400).json({
        success: false,
        code: 'DAMAGE_PHOTO_REQUIRED',
        message: 'Admin cannot charge a damage fee without uploading damage photos',
      });
    }

    const report = await DamageReport.findOneAndUpdate(
      { booking: booking._id },
      {
        $set: {
          booking: booking._id,
          vehicle: vehicle._id,
          user: booking.user,
          reviewedBy: req.user._id,
          qcItems,
          otherDamages,
          totalDamageCostInr,
          notes,
          submittedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    // Roll forward Vehicle QC baseline photos with any newly uploaded return damage images
    // so the next customer starts with the current vehicle condition.
    const nextBaseline = Array.isArray(vehicle.qcBaselinePhotos)
      ? vehicle.qcBaselinePhotos.map((p) => (typeof p.toObject === 'function' ? p.toObject() : { ...p }))
      : [];

    for (const item of qcItems) {
      if (item.qcStatus === 'Failed' && item.afterUrl) {
        const idx = nextBaseline.findIndex(
          (p) => String(p.label).trim().toLowerCase() === String(item.label).trim().toLowerCase()
        );
        if (idx >= 0) {
          nextBaseline[idx] = {
            ...nextBaseline[idx],
            url: item.afterUrl,
            note: item.reason || nextBaseline[idx].note || '',
            updatedAt: new Date(),
          };
        } else {
          nextBaseline.push({
            label: item.label,
            url: item.afterUrl,
            note: item.reason || '',
            updatedAt: new Date(),
          });
        }
      }
    }

    for (const other of otherDamages) {
      const idx = nextBaseline.findIndex(
        (p) => String(p.label).trim().toLowerCase() === String(other.label).trim().toLowerCase()
      );
      if (idx >= 0) {
        nextBaseline[idx] = {
          ...nextBaseline[idx],
          url: other.photoUrl,
          note: other.reason,
          updatedAt: new Date(),
        };
      } else {
        nextBaseline.push({
          label: other.label,
          url: other.photoUrl,
          note: other.reason,
          updatedAt: new Date(),
        });
      }
    }

    vehicle.qcBaselinePhotos = nextBaseline;
    await vehicle.save();

    if (booking.settlement) {
      booking.settlement.damageFee = totalDamageCostInr;
      booking.settlement.damageItems = damageItems;
      await booking.save();
    }

    await recordAuditLog({
      req,
      action: 'DAMAGE_REPORT_SUBMITTED',
      entityType: 'DamageReport',
      entityId: report._id.toString(),
      after: {
        bookingId: booking._id.toString(),
        totalDamageCostInr,
        damageItemsCount: damageItems.length,
      },
    });

    return res.status(200).json({
      success: true,
      report,
      totalDamageCostInr,
      damageItems,
      vehicleBaselinePhotos: vehicle.qcBaselinePhotos,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to submit damage report' });
  }
};

module.exports = {
  getBookingDamageReport,
  submitAdminDamageReport,
};
