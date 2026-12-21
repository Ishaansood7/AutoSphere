const INDIAN_VEHICLE_CATALOG = {
  'Maruti Suzuki': [
    { model: 'Swift', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Manual' },
    { model: 'Baleno', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Dzire', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Ciaz', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Brezza', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Grand Vitara', category: 'SUV', seats: 5, fuelType: 'Hybrid', transmission: 'Automatic' },
    { model: 'Fronx', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Ertiga', category: 'MPV', seats: 7, fuelType: 'CNG', transmission: 'Manual' },
    { model: 'Invicto', category: 'MPV', seats: 7, fuelType: 'Hybrid', transmission: 'Automatic' },
  ],
  Tata: [
    { model: 'Tiago EV', category: 'Hatchback', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Altroz', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Manual' },
    { model: 'Punch', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Punch EV', category: 'SUV', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Nexon', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Nexon EV', category: 'SUV', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Curvv EV', category: 'SUV', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Harrier', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Safari', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
  ],
  Hyundai: [
    { model: 'Grand i10 Nios', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Manual' },
    { model: 'i20', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Aura', category: 'Sedan', seats: 5, fuelType: 'CNG', transmission: 'Manual' },
    { model: 'Verna', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Exter', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Venue', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Creta', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Creta N-Line', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Alcazar', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Ioniq 5', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
  ],
  Mahindra: [
    { model: 'XUV 3XO', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Thar', category: 'SUV', seats: 4, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Thar Roxx', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Scorpio-N', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Scorpio Classic', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Manual' },
    { model: 'XUV700', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'XUV400 EV', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'BE 6', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
  ],
  Toyota: [
    { model: 'Glanza', category: 'Hatchback', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Urban Cruiser Taisor', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Urban Cruiser Hyryder', category: 'SUV', seats: 5, fuelType: 'Hybrid', transmission: 'Automatic' },
    { model: 'Innova Crysta', category: 'MPV', seats: 7, fuelType: 'Diesel', transmission: 'Manual' },
    { model: 'Innova Hycross', category: 'MPV', seats: 7, fuelType: 'Hybrid', transmission: 'Automatic' },
    { model: 'Fortuner', category: 'SUV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Camry Hybrid', category: 'Sedan', seats: 5, fuelType: 'Hybrid', transmission: 'Automatic' },
  ],
  Kia: [
    { model: 'Sonet', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'Seltos', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Carens', category: 'MPV', seats: 7, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'EV6', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
  ],
  Honda: [
    { model: 'Amaze', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'City', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'City e:HEV', category: 'Sedan', seats: 5, fuelType: 'Hybrid', transmission: 'Automatic' },
    { model: 'Elevate', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
  ],
  MG: [
    { model: 'Comet EV', category: 'Electric', seats: 4, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Windsor EV', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'ZS EV', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Astor', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Hector', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
  ],
  Skoda: [
    { model: 'Slavia', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Kushaq', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Kodiaq', category: 'SUV', seats: 7, fuelType: 'Petrol', transmission: 'Automatic' },
  ],
  Volkswagen: [
    { model: 'Virtus', category: 'Sedan', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Taigun', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
  ],
  BMW: [
    { model: '3 Series Gran Limousine', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: '5 Series', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'X1', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'X5', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'iX1', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
  ],
  'Mercedes-Benz': [
    { model: 'A-Class Limousine', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'C-Class', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'E-Class LWB', category: 'Luxury', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'GLA', category: 'SUV', seats: 5, fuelType: 'Diesel', transmission: 'Automatic' },
    { model: 'GLC', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
  ],
  Audi: [
    { model: 'A4', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'A6', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Q3', category: 'SUV', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
    { model: 'Q5', category: 'Luxury', seats: 5, fuelType: 'Petrol', transmission: 'Automatic' },
  ],
  BYD: [
    { model: 'Atto 3', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'Seal', category: 'Electric', seats: 5, fuelType: 'Electric', transmission: 'Automatic' },
    { model: 'eMAX 7', category: 'MPV', seats: 7, fuelType: 'Electric', transmission: 'Automatic' },
  ],
};

const nhtsaCache = new Map();

function getIndianBrands() {
  return Object.keys(INDIAN_VEHICLE_CATALOG).sort((a, b) => a.localeCompare(b));
}

async function getModelsForBrand(brandInput) {
  const rawBrand = String(brandInput || '').trim();
  if (!rawBrand) return [];

  const matchedKey = Object.keys(INDIAN_VEHICLE_CATALOG).find(
    (k) => k.toLowerCase() === rawBrand.toLowerCase()
  );

  if (matchedKey) {
    return INDIAN_VEHICLE_CATALOG[matchedKey];
  }

  // Fallback live lookup via NHTSA vPIC public API for non-Indian/custom brands
  const cacheKey = rawBrand.toLowerCase();
  if (nhtsaCache.has(cacheKey)) {
    return nhtsaCache.get(cacheKey);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMake/${encodeURIComponent(rawBrand)}?format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return [];
    const data = await resp.json();
    const models = Array.isArray(data?.Results)
      ? data.Results.slice(0, 40).map((item) => ({
          model: String(item.Model_Name || '').trim(),
          category: 'Sedan',
          seats: 5,
          fuelType: 'Petrol',
          transmission: 'Automatic',
        }))
      : [];
    const filtered = models.filter((m) => m.model);
    nhtsaCache.set(cacheKey, filtered);
    return filtered;
  } catch {
    return [];
  }
}

module.exports = {
  INDIAN_VEHICLE_CATALOG,
  getIndianBrands,
  getModelsForBrand,
};
