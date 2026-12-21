import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronRight,
  Fuel,
  Gauge,
  MapPin,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';

import { getAllVehicles, searchVehicles } from '../services/vehicleServices';
import { getHubs } from '../services/adminServices';
import { formatINR, resolveMediaUrl } from '../utils/formatters';

const CATEGORIES = [
  'All',
  'Mahindra',
  'Tata Motors',
  'Maruti Suzuki',
  'Hyundai',
  'Toyota',
  'Luxury',
  'SUV',
  'Sedan',
  'Electric SUV',
  'Electric',
];

// Normalize backend or fallback vehicle fields safely
function normalizeVehicle(car, index) {
  return {
    id: car._id || car.id || `car-${index + 1}`,
    brand: car.brand || 'AutoSphere',
    name: car.name || 'Model',
    category: car.category || 'Luxury',
    location: car.location || 'Ludhiana Hub',
    pricePerDay: Number(car.pricePerDay) || 0,
    dynamicDailyRate: car.dynamicDailyRate !== undefined ? Number(car.dynamicDailyRate) : null,
    dynamicAdjustments: Array.isArray(car.dynamicAdjustments) ? car.dynamicAdjustments : [],
    seats: car.seats || 5,
    transmission: car.transmission || 'Automatic',
    fuel: car.fuelType || car.fuel || 'Petrol',
    image: resolveMediaUrl(car.image || '/Assets/Img/front-page.webp'),
    summary:
      car.summary ||
      car.description ||
      'Curated comfort and dependable performance for city drives and highway trips.',
  };
}

function VehicleCard({ car, bookingQuery }) {
  const [imgFailed, setImgFailed] = useState(false);

  const bookUrl = bookingQuery
    ? `/booking?car=${encodeURIComponent(car.id)}&${bookingQuery}`
    : `/booking?car=${encodeURIComponent(car.id)}`;
    
  return (
    <article className="bg-[var(--card-white)] rounded-3xl border border-[var(--border-light)] shadow-sm overflow-hidden flex flex-col justify-between transition hover:-translate-y-0.5 hover:shadow-md">
      <div>
        <div className="relative h-48 bg-[var(--dark-panel)] overflow-hidden">
          {!imgFailed && car.image ? (
            <img
              src={car.image}
              alt={`${car.brand} ${car.name}`}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#161616] to-[#262626] px-4 text-center">
              <span className="text-sm font-bold text-white/80">
                {car.brand} {car.name}
              </span>
            </div>
          )}

          <span className="absolute top-3 left-3 bg-[var(--dark-panel)]/90 text-white text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full">
            {car.category}
          </span>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                {car.brand}
              </p>
              <h3 className="text-lg font-extrabold text-[var(--text-black)] leading-snug">
                {car.name}
              </h3>
            </div>

            <div className="text-right shrink-0">
              {car.dynamicDailyRate !== null && car.dynamicDailyRate !== car.pricePerDay ? (
                <>
                  <p className="text-lg font-extrabold text-[var(--brand-gold)] tabular-nums">
                    {formatINR(car.dynamicDailyRate)}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] line-through tabular-nums">
                    {formatINR(car.pricePerDay)}/day
                  </p>
                </>
              ) : (
                <>
                  <p className="text-lg font-extrabold text-[var(--text-black)] tabular-nums">
                    {formatINR(car.pricePerDay)}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">/day</p>
                </>
              )}
            </div>
          </div>

          <p className="text-xs font-semibold text-[var(--text-muted)] inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[var(--brand-gold)]" />
            {car.location}
          </p>

          <p className="text-sm text-[var(--text-muted)] line-clamp-2">
            {car.summary}
          </p>

          <div className="pt-2 flex items-center justify-between text-xs font-bold text-[var(--text-black)] border-t border-[var(--border-light)]">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[var(--brand-gold)]" /> {car.seats} Seats
            </span>
            <span className="inline-flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-[var(--brand-gold)]" /> {car.transmission}
            </span>
            <span className="inline-flex items-center gap-1">
              <Fuel className="w-3.5 h-3.5 text-[var(--brand-gold)]" /> {car.fuel}
            </span>
          </div>
        </div>
      </div>

      <div className="px-5 pb-5">
        <Link
          to={bookUrl}
          className="w-full inline-flex items-center justify-center gap-2 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition"
        >
          <span>Book Vehicle</span>
          <ArrowUpRight className="w-4 h-4" />
        </Link>
      </div>
    </article>
  );
}

export default function Cars() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = searchParams.get('type') || 'All';
  const initialQuery = searchParams.get('location') || searchParams.get('q') || '';
  const pickupParam = searchParams.get('pickup') || '';
  const returnParam = searchParams.get('return') || '';

  const [vehicles, setVehicles] = useState([]);
  const [hubOptions, setHubOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedHub, setSelectedHub] = useState('All');
  const [searchQuery, setSearchQuery] = useState(initialQuery);

  const bookingQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (pickupParam) p.set('pickup', pickupParam);
    if (returnParam) p.set('return', returnParam);
    return p.toString();
  }, [pickupParam, returnParam]);

  useEffect(() => {
    let active = true;

    const loadVehicles = async () => {
      try {
        setLoading(true);
        setError('');

        const data =
          pickupParam && returnParam
            ? await searchVehicles({ pickupDate: pickupParam, returnDate: returnParam, available: true })
            : await getAllVehicles();
        const list = Array.isArray(data) ? data : data?.vehicles || [];

        if (!active) return;

        setVehicles(list.map(normalizeVehicle));
      } catch (err) {
        if (!active) return;
        setError(
          err?.response?.data?.message ||
            'Unable to load fleet catalog from the server right now. Please try again.'
        );
        setVehicles([]);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadVehicles();

    return () => {
      active = false;
    };
  }, [pickupParam, returnParam, retryTick]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await getHubs(false);
        const names = (data?.hubs || []).map((h) => h.name).filter(Boolean);
        if (active && names.length > 0) {
          setHubOptions(names);
        }
      } catch {
        // Optional hub filter fallback
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredCars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((car) => {
      const matchesCategory =
        selectedCategory === 'All' ||
        car.category.toLowerCase().includes(selectedCategory.toLowerCase()) ||
        car.brand.toLowerCase().includes(selectedCategory.toLowerCase());
      const matchesHub =
        selectedHub === 'All' ||
        car.location.toLowerCase() === selectedHub.toLowerCase();
      const matchesSearch =
        !q ||
        car.name.toLowerCase().includes(q) ||
        car.brand.toLowerCase().includes(q) ||
        car.category.toLowerCase().includes(q) ||
        car.location.toLowerCase().includes(q) ||
        car.fuel.toLowerCase().includes(q);
      return matchesCategory && matchesHub && matchesSearch;
    });
  }, [vehicles, selectedCategory, selectedHub, searchQuery]);

  const resetFilters = () => {
    setSelectedCategory('All');
    setSelectedHub('All');
    setSearchQuery('');
    setSearchParams({});
  };

  return (
    <div className="w-full min-h-screen bg-[var(--bg-main)] pt-28 sm:pt-32 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header Bar */}
        <div className="bg-[var(--card-white)] rounded-3xl px-6 py-5 border border-[var(--border-light)] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--brand-gold)]">
              AutoSphere Fleet
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-black)] tracking-tight mt-0.5">
              Available Vehicles
            </h1>
          </div>

          <Link
            to="/booking"
            className="group inline-flex items-center gap-2.5 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-xl transition self-start sm:self-auto"
          >
            <span>Reserve a Car</span>
            <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>

        {/* API Error Banner with Retry */}
        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Left Sidebar + Right Fleet Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-3 bg-[var(--card-white)] rounded-3xl p-5 border border-[var(--border-light)] shadow-sm space-y-3 lg:sticky lg:top-28">
            <h2 className="text-base font-extrabold text-[var(--text-black)] px-2">
              Categories
            </h2>

            <div className="space-y-1.5">
              {CATEGORIES.map((category) => {
                const isActive = selectedCategory === category;
                const label = category === 'All' ? 'All Vehicles' : category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-left text-sm font-bold transition cursor-pointer ${
                      isActive
                        ? 'bg-[var(--dark-panel)] text-white shadow-sm'
                        : 'text-[var(--text-black)] hover:bg-[var(--bg-main)]'
                    }`}
                  >
                    <span>{label}</span>
                    <ChevronRight
                      className={`w-4 h-4 ${
                        isActive
                          ? 'text-[var(--brand-gold-bright)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="lg:col-span-9 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm text-[var(--text-muted)]">
                <p>
                  Showing{' '}
                  <span className="font-bold text-[var(--text-black)]">
                    {filteredCars.length}
                  </span>{' '}
                  {filteredCars.length === 1 ? 'vehicle' : 'vehicles'}
                </p>
                {(selectedCategory !== 'All' || selectedHub !== 'All' || searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-gold)] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                {hubOptions.length > 0 && (
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={selectedHub}
                      onChange={(e) => setSelectedHub(e.target.value)}
                      aria-label="Filter by hub location"
                      className="w-full sm:w-48 pl-9 pr-3 py-2.5 rounded-xl bg-[var(--card-white)] border border-[var(--border-light)] focus:border-[var(--brand-gold)] focus:outline-none text-sm text-[var(--text-black)] shadow-sm"
                    >
                      <option value="All">All Hubs</option>
                      {hubOptions.map((hubName) => (
                        <option key={hubName} value={hubName}>
                          {hubName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search model or brand..."
                    aria-label="Search vehicles"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--card-white)] border border-[var(--border-light)] focus:border-[var(--brand-gold)] focus:outline-none text-sm text-[var(--text-black)] shadow-sm"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-80 rounded-3xl border border-[var(--border-light)] bg-[var(--card-white)] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredCars.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredCars.map((car) => (
                  <VehicleCard key={car.id} car={car} bookingQuery={bookingQuery} />
                ))}
              </div>
            ) : (
              <div className="bg-[var(--card-white)] rounded-3xl p-12 border border-[var(--border-light)] text-center space-y-4">
                <h3 className="text-xl font-extrabold text-[var(--text-black)]">
                  No vehicles match your current filter
                </h3>
                <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
                  Try clearing your search keyword or switching back to all vehicle categories.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-2 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> Show All Vehicles
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}