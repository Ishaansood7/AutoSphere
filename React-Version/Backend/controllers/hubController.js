const Hub = require('../models/Hub');
const { recordAuditLog } = require('../services/auditService');

const DEFAULT_HUBS = [
  {
    name: 'Ludhiana Hub',
    city: 'Ludhiana',
    state: 'Punjab',
    address: 'Ferozepur Road, Sarabha Nagar, Ludhiana, Punjab 141001',
    lat: 30.8924,
    lng: 75.8266,
    isActive: true,
  },
  {
    name: 'Chandigarh Lounge',
    city: 'Chandigarh',
    state: 'Chandigarh',
    address: 'Sector 17 Plaza, Chandigarh 160017',
    lat: 30.7415,
    lng: 76.7834,
    isActive: true,
  },
  {
    name: 'Airport Terminal Branch',
    city: 'Mohali',
    state: 'Punjab',
    address: 'Shaheed Bhagat Singh International Airport, Mohali 140306',
    lat: 30.6735,
    lng: 76.7885,
    isActive: true,
  },
];

async function ensureDefaultHubsIfEmpty() {
  const count = await Hub.countDocuments();
  if (count === 0) {
    await Hub.insertMany(DEFAULT_HUBS);
  }
}

// GET /api/hubs
const listHubs = async (req, res) => {
  try {
    await ensureDefaultHubsIfEmpty();
    const includeInactive =
      String(req.query.includeInactive || '') === 'true' && req.user?.role === 'admin';
    const filter = includeInactive ? {} : { isActive: true };
    const hubs = await Hub.find(filter).sort({ name: 1 });
    return res.status(200).json({ success: true, count: hubs.length, hubs });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load hub locations' });
  }
};

// GET /api/hubs/geocode?q=... (Admin only — OpenStreetMap Nominatim India search)
const geocodeHubAddress = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.status(400).json({ success: false, message: 'Enter at least 2 characters to search map locations' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&countrycodes=in&format=json&limit=5`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'AutoSphere-CRS/1.0 (ops@autosphere.local)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return res.status(502).json({ success: false, message: 'Map geocoding provider unavailable' });
    }
    const raw = await resp.json();
    const results = Array.isArray(raw)
      ? raw.map((item) => ({
          displayName: item.display_name,
          lat: Number(item.lat),
          lng: Number(item.lon),
        }))
      : [];
    return res.status(200).json({ success: true, results });
  } catch (err) {
    return res.status(502).json({ success: false, message: 'Could not fetch coordinates from map service' });
  }
};

// POST /api/hubs (Admin only)
const createHub = async (req, res) => {
  try {
    const hub = await Hub.create(req.body);
    await recordAuditLog({
      req,
      action: 'HUB_CREATED',
      entityType: 'Hub',
      entityId: hub._id.toString(),
      after: hub,
    });
    return res.status(201).json({ success: true, hub });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'A hub with this name already exists' });
    }
    return res.status(400).json({ success: false, message: err.message || 'Failed to create hub' });
  }
};

// PATCH /api/hubs/:id (Admin only)
const updateHub = async (req, res) => {
  try {
    const existing = await Hub.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Hub not found' });
    }
    const before = existing.toObject();
    const hub = await Hub.findByIdAndUpdate(req.params.id, req.body, {
      returnDocument: 'after',
      runValidators: true,
    });
    await recordAuditLog({
      req,
      action: 'HUB_UPDATED',
      entityType: 'Hub',
      entityId: hub._id.toString(),
      before,
      after: hub,
    });
    return res.status(200).json({ success: true, hub });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: 'A hub with this name already exists' });
    }
    return res.status(400).json({ success: false, message: err.message || 'Failed to update hub' });
  }
};

module.exports = {
  listHubs,
  geocodeHubAddress,
  createHub,
  updateHub,
};
