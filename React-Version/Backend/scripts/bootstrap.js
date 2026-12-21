// Idempotent bootstrap for a development database.
// Creates or syncs the admin account from env vars and seeds demo vehicles
// only when the vehicles collection is empty (or backfills missing Phase 2 fields).
//
// Usage: npm run seed   (from Backend/)

const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');

const REQUIRED_ENV = ['MONGO_URI', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];

const demoVehicles = [
  {
    name: 'AutoSphere Sedan X1',
    brand: 'Toyota',
    model: 'Camry Hybrid',
    category: 'Sedan',
    year: 2025,
    location: 'Ludhiana Hub',
    registrationNumber: 'PB10AS1001',
    status: 'Available',
    transmission: 'Automatic',
    fuelType: 'Hybrid',
    seats: 5,
    pricePerDay: 4500,
    deposit: 5000,
    mileageLimitPerDay: 250,
    image: 'https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?auto=format&fit=crop&w=1200&q=80',
    images: ['https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?auto=format&fit=crop&w=1200&q=80'],
    description: 'Smooth hybrid sedan ideal for city commutes and highway trips.',
    features: ['Bluetooth', 'Cruise Control', 'Backup Camera'],
    available: true,
  },
  {
    name: 'AutoSphere SUV Pro',
    brand: 'Hyundai',
    model: 'Creta N-Line',
    category: 'SUV',
    year: 2026,
    location: 'Chandigarh Lounge',
    registrationNumber: 'CH01AS2002',
    status: 'Available',
    transmission: 'Automatic',
    fuelType: 'Petrol',
    seats: 5,
    pricePerDay: 3800,
    deposit: 5000,
    mileageLimitPerDay: 250,
    image: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80',
    images: ['https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80'],
    description: 'Versatile compact SUV with spacious cabin and modern safety tech.',
    features: ['Apple CarPlay', 'Sunroof', 'Parking Sensors'],
    available: true,
  },
  {
    name: 'AutoSphere EV Pulse',
    brand: 'Tata',
    model: 'Nexon EV Max',
    category: 'Electric SUV',
    year: 2026,
    location: 'Ludhiana Hub',
    registrationNumber: 'PB10AS3003',
    status: 'Available',
    transmission: 'Automatic',
    fuelType: 'Electric',
    seats: 5,
    pricePerDay: 4000,
    deposit: 5000,
    mileageLimitPerDay: 250,
    image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80',
    images: ['https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80'],
    description: 'Zero-emission electric SUV built for quiet, responsive daily driving.',
    features: ['Fast Charging', 'Navigation', 'Keyless Entry'],
    available: true,
  },
];

async function ensureAdmin() {
  const email = String(process.env.ADMIN_EMAIL).trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD);

  let user = await User.findOne({ email }).select('+password');

  if (!user) {
    user = await User.create({
      name: process.env.ADMIN_NAME || 'AutoSphere Admin',
      email,
      phone: process.env.ADMIN_PHONE || '9999999999',
      password,
      role: 'admin',
      isActive: true,
      emailVerified: true,
    });
    console.log(`Admin created: ${email}`);
    return;
  }

  user.password = password;
  user.role = 'admin';
  user.isActive = true;
  user.emailVerified = true;
  await user.save();
  console.log(`Admin updated: ${email}`);
}

async function seedVehiclesIfEmpty() {
  const total = await Vehicle.countDocuments();
  if (total > 0) {
    // Ensure existing demo vehicles have Phase 2 fields backfilled safely.
    for (const demo of demoVehicles) {
      const existing = await Vehicle.findOne({ name: demo.name });
      if (!existing) continue;

      let changed = false;
      if (!existing.location) {
        existing.location = demo.location;
        changed = true;
      }
      if (!existing.registrationNumber) {
        existing.registrationNumber = demo.registrationNumber;
        changed = true;
      }
      if (!existing.status) {
        existing.status = existing.available === false ? 'Maintenance' : demo.status;
        changed = true;
      }
      if (existing.deposit === undefined || existing.deposit === null) {
        existing.deposit = demo.deposit;
        changed = true;
      }
      if (existing.mileageLimitPerDay === undefined || existing.mileageLimitPerDay === null) {
        existing.mileageLimitPerDay = demo.mileageLimitPerDay;
        changed = true;
      }
      if (!Array.isArray(existing.images) || existing.images.length === 0) {
        existing.images = demo.images;
        changed = true;
      }
      if (changed) {
        await existing.save();
      }
    }
    console.log(`Vehicles collection already has ${total} record(s); synced Phase 2 metadata.`);
    return;
  }

  await Vehicle.insertMany(demoVehicles);
  console.log(`Seeded ${demoVehicles.length} demo vehicles.`);
}

async function bootstrap() {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required env in Backend/.env: ${missing.join(', ')}`);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to MongoDB database: ${mongoose.connection.name}`);

  await ensureAdmin();
  await seedVehiclesIfEmpty();

  console.log('Bootstrap complete.');
}

bootstrap()
  .catch((err) => {
    console.error('Bootstrap failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
