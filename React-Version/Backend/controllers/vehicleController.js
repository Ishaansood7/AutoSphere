const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const { recordAuditLog } = require('../services/auditService');
const { notifyOperationalAlert } = require('../services/observabilityService');
const { getIndianBrands, getModelsForBrand } = require('../services/indianVehicleCatalogService');
const { evaluateDynamicPricing } = require('../services/pricingService');
const {
  checkVehicleAvailability,
  getUnavailableVehicleIds,
  parseUtcDate,
} = require('../services/availabilityService');

const ALLOWED_VEHICLE_FIELDS = [
  'name',
  'brand',
  'model',
  'category',
  'year',
  'location',
  'registrationNumber',
  'status',
  'transmission',
  'fuelType',
  'seats',
  'pricePerDay',
  'deposit',
  'mileageLimitPerDay',
  'extraKmChargeInr',
  'mileageRules',
  'image',
  'images',
  'qcBaselinePhotos',
  'description',
  'features',
  'blackoutDates',
  'available',
];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickVehicleFields(body = {}) {
  const payload = {};
  for (const field of ALLOWED_VEHICLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      payload[field] = body[field];
    }
  }
  if (!payload.location && typeof body.branch === 'string' && body.branch.trim()) {
    payload.location = body.branch.trim();
  }
  if (typeof payload.registrationNumber === 'string') {
    const trimmedReg = payload.registrationNumber.trim().toUpperCase();
    payload.registrationNumber = trimmedReg || undefined;
  }
  if (payload.status === 'Maintenance' || payload.status === 'Retired') {
    payload.available = false;
  } else if (payload.status === 'Available' && payload.available === undefined) {
    payload.available = true;
  } else if (payload.available === false && payload.status === undefined) {
    payload.status = 'Maintenance';
  } else if (payload.available === true && payload.status === undefined) {
    payload.status = 'Available';
  }
  return payload;
}

async function runVehicleQuery(params = {}) {
  const filter = {};

  const queryText = String(params.query || params.q || params.search || '').trim();
  if (queryText) {
    const regex = new RegExp(escapeRegex(queryText), 'i');
    filter.$or = [
      { name: regex },
      { brand: regex },
      { model: regex },
      { category: regex },
      { description: regex },
      { location: regex },
    ];
  }

  const category = String(params.category || '').trim();
  if (category && category.toLowerCase() !== 'all') {
    filter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');
  }

  const brand = String(params.brand || '').trim();
  if (brand && brand.toLowerCase() !== 'all') {
    filter.brand = new RegExp(`^${escapeRegex(brand)}$`, 'i');
  }

  const location = String(params.location || params.branch || '').trim();
  if (location && location.toLowerCase() !== 'all') {
    filter.location = new RegExp(escapeRegex(location), 'i');
  }

  const fuelType = String(params.fuelType || '').trim();
  if (fuelType && fuelType.toLowerCase() !== 'all') {
    filter.fuelType = new RegExp(`^${escapeRegex(fuelType)}$`, 'i');
  }

  const transmission = String(params.transmission || '').trim();
  if (transmission && transmission.toLowerCase() !== 'all') {
    filter.transmission = new RegExp(`^${escapeRegex(transmission)}$`, 'i');
  }

  const seatsRaw = params.seats ?? params.minSeats;
  if (seatsRaw !== undefined && seatsRaw !== null && seatsRaw !== '') {
    const minSeats = Number(seatsRaw);
    if (!Number.isFinite(minSeats) || minSeats < 1) {
      const err = new Error('seats must be a positive number');
      err.statusCode = 400;
      throw err;
    }
    filter.seats = { $gte: Math.floor(minSeats) };
  }

  const minPriceRaw = params.minPricePerDay ?? params.minPrice;
  const maxPriceRaw = params.maxPricePerDay ?? params.maxPrice;
  if (
    (minPriceRaw !== undefined && minPriceRaw !== null && minPriceRaw !== '') ||
    (maxPriceRaw !== undefined && maxPriceRaw !== null && maxPriceRaw !== '')
  ) {
    filter.pricePerDay = {};
    if (minPriceRaw !== undefined && minPriceRaw !== null && minPriceRaw !== '') {
      const minP = Number(minPriceRaw);
      if (!Number.isFinite(minP) || minP < 0) {
        const err = new Error('minPricePerDay must be a non-negative number');
        err.statusCode = 400;
        throw err;
      }
      filter.pricePerDay.$gte = minP;
    }
    if (maxPriceRaw !== undefined && maxPriceRaw !== null && maxPriceRaw !== '') {
      const maxP = Number(maxPriceRaw);
      if (!Number.isFinite(maxP) || maxP < 0) {
        const err = new Error('maxPricePerDay must be a non-negative number');
        err.statusCode = 400;
        throw err;
      }
      filter.pricePerDay.$lte = maxP;
    }
  }

  if (params.status && ['Available', 'Maintenance', 'Retired'].includes(String(params.status))) {
    filter.status = String(params.status);
  } else if (params.available !== undefined && params.available !== '') {
    const wantAvailable = params.available === true || String(params.available).toLowerCase() === 'true';
    if (wantAvailable) {
      filter.available = true;
      filter.status = 'Available';
    } else {
      filter.$and = filter.$and || [];
      filter.$and.push({ $or: [{ available: false }, { status: { $ne: 'Available' } }] });
    }
  }

  const fromInput = params.pickupDate || params.from;
  const toInput = params.returnDate || params.to;
  if ((fromInput && !toInput) || (!fromInput && toInput)) {
    const err = new Error('Both pickupDate and returnDate are required when filtering by dates');
    err.statusCode = 400;
    throw err;
  }

  if (fromInput && toInput) {
    const { date: pickupDate } = parseUtcDate(fromInput, 'pickupDate');
    const { date: returnDate } = parseUtcDate(toInput, 'returnDate');
    if (returnDate <= pickupDate) {
      const err = new Error('returnDate must be after pickupDate');
      err.statusCode = 400;
      throw err;
    }
    const unavailableIds = await getUnavailableVehicleIds(pickupDate, returnDate);
    if (unavailableIds.size > 0) {
      filter._id = { $nin: Array.from(unavailableIds) };
    }
  }

  const page = Math.max(1, Number.parseInt(params.page || '1', 10) || 1);
  const rawLimit = Number.parseInt(params.limit || '50', 10) || 50;
  const limit = Math.min(100, Math.max(1, rawLimit));
  const skip = (page - 1) * limit;

  let sortSpec = { createdAt: -1 };
  if (params.sort === 'price' || params.sort === 'price_asc') {
    sortSpec = { pricePerDay: 1 };
  } else if (params.sort === 'price_desc') {
    sortSpec = { pricePerDay: -1 };
  }

  const [vehicles, total] = await Promise.all([
    Vehicle.find(filter).sort(sortSpec).skip(skip).limit(limit),
    Vehicle.countDocuments(filter),
  ]);

  return {
    vehicles,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

const getVehicles = async (req, res) => {
  try {
    const result = await runVehicleQuery(req.query);
    return res.status(200).json({
      success: true,
      count: result.vehicles.length,
      pagination: result.pagination,
      vehicles: result.vehicles,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.statusCode ? err.message : 'Failed to fetch vehicles',
    });
  }
};

const getVehicleById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid vehicle ID' });
    }
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }
    return res.status(200).json({ success: true, vehicle });
  } catch (err) {
    return res.status(400).json({ success: false, message: 'Invalid vehicle ID' });
  }
};

const searchVehicles = async (req, res) => {
  try {
    const mergedParams = { ...req.query, ...(req.body || {}) };
    const result = await runVehicleQuery(mergedParams);
    let vehicles = result.vehicles;

    const pickupInput = mergedParams.pickupDate || mergedParams.from;
    const returnInput = mergedParams.returnDate || mergedParams.to;
    if (pickupInput && returnInput && vehicles.length > 0) {
      const { date: pickupDate } = parseUtcDate(pickupInput, 'pickupDate');
      const { date: returnDate } = parseUtcDate(returnInput, 'returnDate');
      if (returnDate > pickupDate) {
        vehicles = await Promise.all(
          vehicles.map(async (v) => {
            const plain = typeof v.toObject === 'function' ? v.toObject() : { ...v };
            const dyn = await evaluateDynamicPricing({
              vehicle: plain,
              pickupDate,
              returnDate,
              pickupLocation: mergedParams.location || plain.location,
            });
            return {
              ...plain,
              dynamicDailyRate: dyn.effectiveDailyRate,
              dynamicMultiplier: dyn.dynamicMultiplier,
              dynamicAdjustments: dyn.dynamicAdjustments,
            };
          })
        );
      }
    }

    return res.status(200).json({
      success: true,
      count: vehicles.length,
      pagination: result.pagination,
      vehicles,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.statusCode ? err.message : 'Vehicle search failed',
    });
  }
};

const getVehicleAvailability = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid vehicle ID' });
    }
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    const fromInput = req.query.from || req.query.pickupDate;
    const toInput = req.query.to || req.query.returnDate;
    const { date: pickupDate } = parseUtcDate(fromInput, 'from');
    const { date: returnDate } = parseUtcDate(toInput, 'to');
    if (returnDate <= pickupDate) {
      return res.status(400).json({
        success: false,
        message: 'Return date must be after pickup date',
      });
    }

    const result = await checkVehicleAvailability(vehicle, pickupDate, returnDate);
    return res.status(200).json({
      success: true,
      vehicleId: vehicle._id,
      from: pickupDate.toISOString(),
      to: returnDate.toISOString(),
      available: result.available,
      reason: result.reason,
      conflicts: result.conflicts,
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Failed to check vehicle availability',
    });
  }
};

const createVehicle = async (req, res) => {
  try {
    const payload = pickVehicleFields(req.body);
    const vehicle = await Vehicle.create(payload);

    await recordAuditLog({
      req,
      action: 'VEHICLE_CREATED',
      entityType: 'Vehicle',
      entityId: vehicle._id.toString(),
      before: null,
      after: vehicle,
    });

    return res.status(201).json({ success: true, vehicle });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A vehicle with this registration number already exists',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    return res.status(500).json({ success: false, message: 'Failed to create vehicle' });
  }
};

const updateVehicle = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid vehicle ID' });
    }
    const existing = await Vehicle.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    const beforeSnapshot = existing.toObject();
    const payload = pickVehicleFields(req.body);
    const puttingOffline =
      (payload.status && payload.status !== 'Available') || payload.available === false;

    if (puttingOffline) {
      const conflictingBookings = await Booking.find({
        vehicle: existing._id,
        status: { $in: ['Confirmed', 'Active'] },
        returnDate: { $gt: new Date() },
      }).select('_id user pickupDate returnDate status');

      if (conflictingBookings.length > 0 && req.body?.forceMaintenance !== true) {
        return res.status(409).json({
          success: false,
          message: `Vehicle has ${conflictingBookings.length} upcoming confirmed or active booking(s). Rebook customers or pass forceMaintenance: true to override.`,
          code: 'VEHICLE_HAS_FUTURE_BOOKINGS',
          conflictingBookingCount: conflictingBookings.length,
          conflictingBookingIds: conflictingBookings.map((b) => b._id.toString()),
        });
      }

      if (conflictingBookings.length > 0 && req.body?.forceMaintenance === true) {
        await notifyOperationalAlert('vehicle.maintenance_with_active_bookings', {
          vehicleId: existing._id.toString(),
          conflictingBookingCount: conflictingBookings.length,
        });
      }
    }

    const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, payload, {
      returnDocument: 'after',
      runValidators: true,
    });

    await recordAuditLog({
      req,
      action: 'VEHICLE_UPDATED',
      entityType: 'Vehicle',
      entityId: vehicle._id.toString(),
      before: beforeSnapshot,
      after: vehicle,
    });

    return res.status(200).json({ success: true, vehicle });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A vehicle with this registration number already exists',
      });
    }
    return res.status(400).json({ success: false, message: err.message || 'Failed to update vehicle' });
  }
};

const deleteVehicle = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid vehicle ID' });
    }
    const vehicle = await Vehicle.findByIdAndDelete(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }

    await recordAuditLog({
      req,
      action: 'VEHICLE_DELETED',
      entityType: 'Vehicle',
      entityId: vehicle._id.toString(),
      before: vehicle,
      after: null,
    });

    return res.status(200).json({ success: true, message: 'Vehicle deleted successfully' });
  } catch (err) {
    return res.status(400).json({ success: false, message: 'Failed to delete vehicle' });
  }
};

const getCatalogBrands = (_req, res) => {
  return res.status(200).json({
    success: true,
    brands: getIndianBrands(),
  });
};

const getCatalogModels = async (req, res) => {
  const brand = String(req.query.brand || '').trim();
  if (!brand) {
    return res.status(400).json({ success: false, message: 'brand query parameter is required' });
  }
  const models = await getModelsForBrand(brand);
  return res.status(200).json({
    success: true,
    brand,
    models,
  });
};

module.exports = {
  getVehicles,
  getVehicleById,
  getVehicleAvailability,
  searchVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getCatalogBrands,
  getCatalogModels,
};
