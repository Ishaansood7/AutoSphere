import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Baby,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Fuel,
  Gauge,
  Headphones,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Shield,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { getMyKycDocuments, getMyLoyaltyProfile } from '../services/authServices';
import PaymentStep from '../components/PaymentStep';
import { getAllVehicles } from '../services/vehicleServices';
import { getHubs } from '../services/adminServices';
import { createBooking, getBookingQuote } from '../services/bookingServices';
import {
  addDaysToUtcDateInput,
  formatINR,
  formatLocalDateTime,
  formatUTCDate,
  resolveMediaUrl,
  toUtcDateInputValue,
} from '../utils/formatters';

const PROTECTION_OPTIONS = [
  {
    id: 'basic',
    badge: null,
    title: 'Basic (Included)',
    description: 'Standard third-party liability coverage included with rental.',
    dailyRate: 0,
  },
  {
    id: 'standard',
    badge: 'RECOMMENDED',
    title: 'Standard Protection',
    description: 'Collision damage waiver with reduced excess liability.',
    dailyRate: 400,
  },
  {
    id: 'premium',
    badge: 'FULL COVER',
    title: 'Premium Peace of Mind',
    description: 'Zero deductible coverage & 24/7 priority roadside concierge.',
    dailyRate: 900,
  },
];

const EXTRA_SERVICES = [
  {
    id: 'gps',
    title: 'Advanced GPS Navigation',
    description: 'Offline maps and real-time highway traffic routing.',
    price: 250,
    priceType: 'perDay',
    icon: Navigation,
  },
  {
    id: 'delivery',
    title: 'Concierge Doorstep Delivery',
    description: 'Delivered directly to your home, hotel, or airport gate.',
    price: 750,
    priceType: 'flat',
    icon: Truck,
  },
  {
    id: 'child_seat',
    title: 'Child Safety Seat',
    description: 'ISOFIX-compatible child restraint fitted before pickup.',
    price: 200,
    priceType: 'perDay',
    icon: Baby,
  },
];

const BRANCH_LOCATIONS = [
  'Ludhiana Hub',
  'Chandigarh Lounge',
  'Airport Terminal Branch',
];

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeVehicle(car) {
  return {
    id: String(car._id || car.id),
    name: car.name || 'Vehicle',
    brand: car.brand || 'AutoSphere',
    model: car.model || '',
    category: car.category || 'Fleet',
    location: car.location || 'Ludhiana Hub',
    registrationNumber: car.registrationNumber || '',
    status: car.status || (car.available === false ? 'Maintenance' : 'Available'),
    available: car.available !== false && car.status !== 'Maintenance' && car.status !== 'Retired',
    pricePerDay: Number(car.pricePerDay) || 0,
    deposit: Number(car.deposit ?? 5000),
    mileageLimitPerDay: Number(car.mileageLimitPerDay ?? 250),
    transmission: String(car.transmission || 'Automatic').toUpperCase(),
    fuelType: car.fuelType || 'Petrol',
    seats: Number(car.seats) || 5,
    image: resolveMediaUrl(car.image || '/Assets/Img/front-page.webp'),
  };
}

export default function Booking() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();

  const incomingCar = location.state?.selectedCar;
  const queryCarId = searchParams.get('car');
  const queryPickup = searchParams.get('pickup');
  const queryReturn = searchParams.get('return');
  const queryPromo = (searchParams.get('promo') || '').trim().toUpperCase();

  const todayUtc = useMemo(() => toUtcDateInputValue(), []);
  const defaultPickup = useMemo(
    () => (queryPickup && queryPickup >= todayUtc ? queryPickup : addDaysToUtcDateInput(todayUtc, 1)),
    [queryPickup, todayUtc]
  );
  const defaultReturn = useMemo(
    () => (queryReturn && queryReturn > defaultPickup ? queryReturn : addDaysToUtcDateInput(defaultPickup, 3)),
    [queryReturn, defaultPickup]
  );

  const [fleetVehicles, setFleetVehicles] = useState([]);
  const [hubNames, setHubNames] = useState(BRANCH_LOCATIONS);
  const [loadingFleet, setLoadingFleet] = useState(true);
  const [fleetError, setFleetError] = useState('');
  const [fleetReloadTick, setFleetReloadTick] = useState(0);

  const [manualCarId, setManualCarId] = useState(null);
  const [pickupLocationOverride, setPickupLocationOverride] = useState(null);
  const [dropoffLocation, setDropoffLocation] = useState('Chandigarh Lounge');
  const [pickupDate, setPickupDate] = useState(defaultPickup);
  const [returnDate, setReturnDate] = useState(defaultReturn);

  const [protectionId, setProtectionId] = useState('basic');
  const [paymentPlan, setPaymentPlan] = useState('full');
  const [selectedServices, setSelectedServices] = useState([]);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [promoInput, setPromoInput] = useState(queryPromo);
  const [appliedCampaignCode, setAppliedCampaignCode] = useState(queryPromo);
  const [myLoyaltyCards, setMyLoyaltyCards] = useState([]);
  const [dlStatus, setDlStatus] = useState(null);

  const [quoteResult, setQuoteResult] = useState({
    key: '',
    data: null,
    error: '',
  });

  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdBooking, setCreatedBooking] = useState(null);
  const [failedImgId, setFailedImgId] = useState(null);

  useEffect(() => {
    let active = true;
    const loadVehicles = async () => {
      try {
        setLoadingFleet(true);
        setFleetError('');
        const data = await getAllVehicles({ limit: 50 });
        const list = Array.isArray(data) ? data : data?.vehicles || [];
        if (!active) return;
        setFleetVehicles(list.map(normalizeVehicle));
      } catch (err) {
        if (!active) return;
        setFleetError(err.message || 'Could not load vehicles from the server.');
      } finally {
        if (active) setLoadingFleet(false);
      }
    };
    loadVehicles();
    return () => {
      active = false;
    };
  }, [fleetReloadTick]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getHubs(false);
        const activeNames = (res?.hubs || []).map((h) => h.name).filter(Boolean);
        if (active && activeNames.length > 0) {
          setHubNames(activeNames);
        }
      } catch {
        // Keep default fallback hubs if public hub fetch fails
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    (async () => {
      try {
        const [loyaltyRes, kycRes] = await Promise.allSettled([
          getMyLoyaltyProfile(),
          getMyKycDocuments(),
        ]);
        if (!active) return;
        if (loyaltyRes.status === 'fulfilled') {
          setMyLoyaltyCards((loyaltyRes.value?.cards || []).filter((c) => c.eligibleByTier));
        }
        if (kycRes.status === 'fulfilled') {
          setDlStatus(kycRes.value?.dlStatus || null);
        }
      } catch {
        // Optional wallet/kyc status
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const resolvedCarId = useMemo(() => {
    if (fleetVehicles.length === 0) return null;
    if (manualCarId && fleetVehicles.some((v) => v.id === manualCarId)) {
      return manualCarId;
    }
    if (queryCarId) {
      const match = fleetVehicles.find((v) => v.id === String(queryCarId));
      if (match) return match.id;
    }
    if (incomingCar) {
      const incomingId = String(incomingCar._id || incomingCar.id || '');
      const match = fleetVehicles.find(
        (v) =>
          v.id === incomingId ||
          v.name.toLowerCase() === String(incomingCar.name || '').toLowerCase()
      );
      if (match) return match.id;
    }
    return null;
  }, [fleetVehicles, manualCarId, queryCarId, incomingCar]);

  const selectedCar = useMemo(
    () => fleetVehicles.find((v) => v.id === resolvedCarId) || null,
    [fleetVehicles, resolvedCarId]
  );

  const selectedCarLocation = selectedCar?.location || '';
  const pickupLocation = pickupLocationOverride ?? (selectedCarLocation || hubNames[0]);
  const availableLocations = useMemo(() => {
    const set = new Set(hubNames);
    if (selectedCarLocation) set.add(selectedCarLocation);
    return Array.from(set);
  }, [hubNames, selectedCarLocation]);

  const addonsSignature = useMemo(() => [...selectedServices].sort().join(','), [selectedServices]);
  const quoteKey = selectedCar
    ? `${selectedCar.id}|${pickupDate}|${returnDate}|${pickupLocation}|${protectionId}|${paymentPlan}|${addonsSignature}|${appliedCampaignCode}`
    : '';

  useEffect(() => {
    if (!selectedCar || !pickupDate || !returnDate) return;
    let active = true;

    getBookingQuote({
      vehicleId: selectedCar.id,
      pickupDate,
      returnDate,
      pickupLocation,
      protectionPlan: protectionId,
      paymentPlan,
      addOns: selectedServices,
      ...(appliedCampaignCode ? { campaignCode: appliedCampaignCode } : {}),
    })
      .then((data) => {
        if (!active) return;
        setQuoteResult({ key: quoteKey, data, error: '' });
      })
      .catch((err) => {
        if (!active) return;
        setQuoteResult({
          key: quoteKey,
          data: null,
          error: err.message || 'Unable to compute quote for selected dates.',
        });
      });

    return () => {
      active = false;
    };
  }, [selectedCar, pickupDate, returnDate, pickupLocation, protectionId, paymentPlan, selectedServices, addonsSignature, appliedCampaignCode, quoteKey]);

  const quoteLoading = Boolean(quoteKey) && quoteResult.key !== quoteKey;
  const activeQuoteResponse = quoteResult.key === quoteKey ? quoteResult.data : null;
  const quoteError = quoteResult.key === quoteKey ? quoteResult.error : '';
  const quote = activeQuoteResponse?.quote || null;
  const isAvailableForDates = activeQuoteResponse ? Boolean(activeQuoteResponse.available) : true;
  const unavailableReason = activeQuoteResponse?.unavailableReason || '';

  const resetCheckoutNotices = () => {
    setSubmitError('');
    setCreatedBooking(null);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleSelectVehicle = (carId) => {
    setManualCarId(carId || null);
    setPickupLocationOverride(null);
    setFailedImgId(null);
    if (carId) {
      setSearchParams({ car: carId });
    } else {
      setSearchParams({});
    }
    resetCheckoutNotices();
  };

  const handlePickupDateChange = (nextPickup) => {
    setPickupDate(nextPickup);
    if (nextPickup && returnDate <= nextPickup) {
      setReturnDate(addDaysToUtcDateInput(nextPickup, 1));
    }
    resetCheckoutNotices();
  };

  const handleReturnDateChange = (nextReturn) => {
    setReturnDate(nextReturn);
    resetCheckoutNotices();
  };

  const toggleService = (id) => {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    resetCheckoutNotices();
  };

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    if (!selectedCar) return;

    if (!isAuthenticated) {
      setSubmitError('Please sign in to create a booking reservation.');
      return;
    }

    if (!agreementAccepted) {
      setSubmitError('Please confirm that you accept the rental terms and cancellation policy.');
      return;
    }

    setSubmitError('');
    setSubmitting(true);

    try {
      const response = await createBooking(
        {
          vehicleId: selectedCar.id,
          pickupDate,
          returnDate,
          pickupLocation,
          dropoffLocation,
          protectionPlan: protectionId,
          paymentPlan,
          addOns: selectedServices,
          agreementAccepted: true,
          ...(appliedCampaignCode ? { campaignCode: appliedCampaignCode } : {}),
        },
        idempotencyKey
      );
      setCreatedBooking(response?.booking || null);
    } catch (err) {
      setSubmitError(err.message || 'Could not create reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const loginRedirectUrl = `/login?next=${encodeURIComponent(`${location.pathname}${location.search || ''}`)}`;

  return (
    <div className="min-h-screen bg-[#f6f6f4] text-[#111315] pt-28 sm:pt-32 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#e5e5e0]">
          <Link
            to="/cars"
            className="inline-flex items-center gap-2 text-lg sm:text-xl font-extrabold tracking-tight text-[#111315] hover:text-[#b47b14] transition"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Complete Reservation</span>
          </Link>

          <div className="flex items-center gap-3">
            {selectedCar && (
              <button
                type="button"
                onClick={() => handleSelectVehicle(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#fff0f0] border border-[#ffcdd2] hover:border-[#d32f2f] hover:bg-[#d32f2f] hover:text-white text-xs font-bold text-[#d32f2f] transition cursor-pointer"
              >
                <span>Clear Selection</span>
              </button>
            )}

            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#fbf4e4] border border-[#edd8a6] text-xs font-bold text-[#9c650c]">
              <Shield className="w-3.5 h-3.5" />
              <span>Server-Verified INR Quote</span>
            </span>
          </div>
        </div>

        {/* Loading Fleet State */}
        {loadingFleet ? (
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              <div className="h-48 rounded-2xl bg-white border border-[#e6e6e1] animate-pulse" />
              <div className="h-44 rounded-2xl bg-white border border-[#e6e6e1] animate-pulse" />
              <div className="h-44 rounded-2xl bg-white border border-[#e6e6e1] animate-pulse" />
            </div>
            <div className="lg:col-span-5 h-96 rounded-3xl bg-[#121417]/90 animate-pulse" />
          </div>
        ) : fleetError ? (
          <div className="mt-8 bg-white rounded-3xl border border-red-200 p-10 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="text-xl font-extrabold text-[#111315]">
              Unable to Load Fleet
            </h1>
            <p className="text-sm text-[#686d76] max-w-md mx-auto">{fleetError}</p>
            <button
              type="button"
              onClick={() => setFleetReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : !selectedCar ? (
          <div className="mt-8 bg-white rounded-3xl border border-[#e6e6e1] py-16 px-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
            <div className="max-w-lg mx-auto space-y-5">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#111315]">
                Select a Vehicle to Reserve
              </h1>
              <p className="text-xs sm:text-sm text-[#686d76] leading-relaxed">
                Choose a vehicle from our live fleet below or browse full specifications on the fleet page.
              </p>

              {fleetVehicles.length > 0 && (
                <div className="max-w-sm mx-auto">
                  <select
                    aria-label="Choose a vehicle"
                    value=""
                    onChange={(e) => handleSelectVehicle(e.target.value)}
                    className="w-full rounded-xl border border-[#e3e3dd] bg-[#f9fafb] px-4 py-3 text-sm font-bold text-[#111315] focus:border-[#c88712] focus:outline-none cursor-pointer"
                  >
                    <option value="" disabled>
                      Choose a vehicle ({fleetVehicles.length} in catalog)...
                    </option>
                    {fleetVehicles.map((veh) => (
                      <option key={veh.id} value={veh.id}>
                        {veh.name} — {formatINR(veh.pricePerDay)}/day ({veh.location})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-1">
                <Link
                  to="/cars"
                  className="inline-flex items-center gap-2 bg-[#c88d14] hover:bg-[#b47b0e] text-white text-xs sm:text-sm font-bold px-6 py-3 rounded-xl shadow-xs transition"
                >
                  <span>Explore Available Cars</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <>
            {!isAuthenticated && (
              <div className="mt-6 bg-white border border-[#edd8a6] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <p className="text-xs font-bold text-[#9c650c]">
                  Sign in to lock your dates and create a reservation under your AutoSphere account.
                </p>
                <Link
                  to={loginRedirectUrl}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#111315] text-white text-xs font-bold hover:bg-[#c88712] transition shrink-0"
                >
                  Sign In / Register
                </Link>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="mt-6 bg-red-50 border border-red-200 rounded-2xl p-4 text-xs font-bold text-red-700"
              >
                {submitError}
              </div>
            )}

            {createdBooking && (
              <div className="mt-6 space-y-4">
                <div className="bg-white border border-[#d4961a] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#c88712] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-[#b47b14]">
                          {createdBooking.paymentStatus === 'Paid'
                            ? `Reservation Confirmed · Ref #${String(createdBooking._id).slice(-6).toUpperCase()}`
                            : `Reservation Hold Created · Ref #${String(createdBooking._id).slice(-6).toUpperCase()}`}
                        </p>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                          {createdBooking.status} ({createdBooking.paymentStatus})
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#111315]">
                        {selectedCar.name} · {formatUTCDate(createdBooking.pickupDate)} →{' '}
                        {formatUTCDate(createdBooking.returnDate)} ({createdBooking.totalDays}{' '}
                        {createdBooking.totalDays === 1 ? 'Day' : 'Days'}) —{' '}
                        {formatINR(createdBooking.totalPrice)}
                      </p>
                      {createdBooking.status === 'Pending' && createdBooking.holdExpiresAt && (
                        <p className="text-xs text-[#686d76] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#b47b14]" />
                          <span>
                            Dates reserved until {formatLocalDateTime(createdBooking.holdExpiresAt)}. Complete Razorpay test-mode payment below to confirm.
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Link
                      to="/my-bookings"
                      className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#111315] text-white text-xs font-bold hover:bg-[#c88712] transition"
                    >
                      Manage in My Bookings
                    </Link>
                    <Link
                      to="/dashboard"
                      className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-[#e3e3dd] text-[#111315] text-xs font-bold hover:bg-[#f6f6f4] transition"
                    >
                      Dashboard
                    </Link>
                  </div>
                </div>

                <PaymentStep
                  booking={createdBooking}
                  onPaymentSuccess={(verified) => {
                    if (verified?.booking) {
                      setCreatedBooking(verified.booking);
                    }
                  }}
                />
              </div>
            )}

            <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT COLUMN */}
              <div className="lg:col-span-7 space-y-8">
                {/* 01. VEHICLE SUMMARY */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#686d76]">
                      01. VEHICLE SUMMARY
                    </h2>
                    <select
                      aria-label="Switch selected vehicle"
                      value={selectedCar.id}
                      onChange={(e) => handleSelectVehicle(e.target.value)}
                      className="text-xs font-bold bg-white border border-[#e3e3dd] rounded-lg px-3 py-1.5 text-[#111315] focus:outline-none cursor-pointer"
                    >
                      {fleetVehicles.map((veh) => (
                        <option key={veh.id} value={veh.id}>
                          {veh.name} ({formatINR(veh.pricePerDay)}/day)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#e6e6e1] p-4 sm:p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    <div className="sm:col-span-5 relative h-44 sm:h-40 rounded-xl overflow-hidden bg-[#16181c]">
                      {failedImgId !== selectedCar.id && selectedCar.image ? (
                        <img
                          src={selectedCar.image}
                          alt={`${selectedCar.brand} ${selectedCar.name}`}
                          onError={() => setFailedImgId(selectedCar.id)}
                          className="w-full h-full object-cover object-center"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#16181c] to-[#262a30] px-4 text-center">
                          <span className="text-xs font-bold text-white/80">
                            {selectedCar.name}
                          </span>
                        </div>
                      )}
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#111315]/90 text-[10px] font-extrabold uppercase tracking-wider text-white">
                        {selectedCar.status}
                      </span>
                    </div>

                    <div className="sm:col-span-7 space-y-2.5">
                      <p className="text-xs font-bold text-[#c88712]">
                        {selectedCar.brand} · {selectedCar.category}
                      </p>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-[#111315] leading-snug">
                        {selectedCar.name}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-[#4b5058]">
                        <span className="font-extrabold text-sm text-[#111315] tabular-nums">
                          {formatINR(selectedCar.pricePerDay)}
                          <span className="font-normal text-xs text-[#686d76]">/day</span>
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold">
                          <MapPin className="w-3.5 h-3.5 text-[#c88712]" />
                          {selectedCar.location}
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                          <Wrench className="w-3.5 h-3.5 text-[#686d76]" />
                          {selectedCar.transmission}
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Fuel className="w-3.5 h-3.5 text-[#686d76]" />
                          {selectedCar.fuelType}
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Users className="w-3.5 h-3.5 text-[#686d76]" />
                          {selectedCar.seats} Seats
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Gauge className="w-3.5 h-3.5 text-[#686d76]" />
                          {selectedCar.mileageLimitPerDay} km/day included
                        </span>
                      </div>

                      {selectedCar.registrationNumber && (
                        <p className="text-[11px] font-mono text-[#686d76]">
                          Reg: {selectedCar.registrationNumber} · Refundable Deposit: {formatINR(selectedCar.deposit)}
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                {/* 02. TRIP DETAILS & DURATION */}
                <section className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#686d76]">
                    02. TRIP DETAILS &amp; DATES (UTC)
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white rounded-2xl border border-[#e6e6e1] p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-3">
                      <label
                        htmlFor="booking-pickup-location"
                        className="block text-[10px] font-extrabold uppercase tracking-widest text-[#7c818a]"
                      >
                        PICK-UP DATE &amp; LOCATION
                      </label>
                      <select
                        id="booking-pickup-location"
                        value={pickupLocation}
                        onChange={(e) => {
                          setPickupLocationOverride(e.target.value);
                          resetCheckoutNotices();
                        }}
                        className="w-full text-sm font-extrabold text-[#111315] bg-transparent focus:outline-none cursor-pointer"
                      >
                        {availableLocations.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2.5 pt-1">
                        <span className="w-7 h-7 rounded-lg bg-[#f3f3f0] text-[#686d76] flex items-center justify-center shrink-0">
                          <Compass className="w-3.5 h-3.5" />
                        </span>
                        <input
                          id="booking-pickup-date"
                          type="date"
                          aria-label="Pick-up date"
                          min={todayUtc}
                          value={pickupDate}
                          onChange={(e) => handlePickupDateChange(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#e5e5e0] text-xs font-semibold text-[#111315] focus:border-[#c88712] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-[#e6e6e1] p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-3">
                      <label
                        htmlFor="booking-dropoff-location"
                        className="block text-[10px] font-extrabold uppercase tracking-widest text-[#7c818a]"
                      >
                        DROP-OFF DATE &amp; LOCATION
                      </label>
                      <select
                        id="booking-dropoff-location"
                        value={dropoffLocation}
                        onChange={(e) => {
                          setDropoffLocation(e.target.value);
                          resetCheckoutNotices();
                        }}
                        className="w-full text-sm font-extrabold text-[#111315] bg-transparent focus:outline-none cursor-pointer"
                      >
                        {availableLocations.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2.5 pt-1">
                        <span className="w-7 h-7 rounded-lg bg-[#eef3fb] text-[#3b66a8] text-[11px] font-extrabold flex items-center justify-center shrink-0">
                          R
                        </span>
                        <input
                          id="booking-return-date"
                          type="date"
                          aria-label="Return date"
                          min={addDaysToUtcDateInput(pickupDate, 1)}
                          value={returnDate}
                          onChange={(e) => handleReturnDateChange(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#e5e5e0] text-xs font-semibold text-[#111315] focus:border-[#c88712] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Availability Status Banner */}
                  {quoteError ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700"
                    >
                      {quoteError}
                    </div>
                  ) : !quoteLoading && !isAvailableForDates ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {unavailableReason || 'Vehicle is not available for the chosen dates. Try different dates.'}
                      </span>
                    </div>
                  ) : quote ? (
                    <div className="bg-[#fbf8f1] border border-[#f2ead7] rounded-xl px-4 py-3 text-xs text-[#5d594e] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Server-verified duration:{' '}
                        <span className="font-extrabold text-[#b47b14]">
                          {quote.days} {quote.days === 1 ? 'Day' : 'Days'}
                        </span>
                      </span>
                      <span className="font-bold text-emerald-700">
                        Available for selected dates
                      </span>
                    </div>
                  ) : null}
                </section>

                {/* 03. PROTECTION OPTIONS */}
                <section className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#686d76]">
                    03. PROTECTION OPTIONS
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {PROTECTION_OPTIONS.map((plan) => {
                      const active = protectionId === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => {
                            setProtectionId(plan.id);
                            resetCheckoutNotices();
                          }}
                          className={`relative text-left rounded-2xl p-5 border transition cursor-pointer flex flex-col justify-between min-h-[160px] ${
                            active
                              ? 'bg-[#111315] text-white border-[#111315] shadow-md'
                              : 'bg-white text-[#111315] border-[#e6e6e1] hover:border-[#c88712]'
                          }`}
                        >
                          {plan.badge && (
                            <span
                              className={`absolute top-0 right-4 px-2.5 py-1 rounded-b-lg text-[9px] font-extrabold uppercase tracking-wider ${
                                plan.badge === 'RECOMMENDED'
                                  ? 'bg-[#d99b1e] text-[#111315]'
                                  : 'bg-[#f4f4f1] text-[#3a3e45]'
                              }`}
                            >
                              {plan.badge}
                            </span>
                          )}

                          <div className="space-y-2 pr-2">
                            <h3 className="text-sm font-extrabold leading-snug">
                              {plan.title}
                            </h3>
                            <p
                              className={`text-xs leading-relaxed ${
                                active ? 'text-gray-300' : 'text-[#686d76]'
                              }`}
                            >
                              {plan.description}
                            </p>
                          </div>

                          <p
                            className={`text-sm font-extrabold pt-4 tabular-nums ${
                              active ? 'text-white' : 'text-[#111315]'
                            }`}
                          >
                            {plan.dailyRate === 0 ? 'Included' : `+${formatINR(plan.dailyRate)} / day`}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 04. ADDITIONAL SERVICES */}
                <section className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#686d76]">
                    04. ADDITIONAL SERVICES
                  </h2>

                  <div className="space-y-3">
                    {EXTRA_SERVICES.map((srv) => {
                      const Icon = srv.icon;
                      const checked = selectedServices.includes(srv.id);
                      return (
                        <div
                          key={srv.id}
                          onClick={() => toggleService(srv.id)}
                          role="checkbox"
                          aria-checked={checked}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleService(srv.id);
                            }
                          }}
                          className="bg-white rounded-2xl border border-[#e6e6e1] hover:border-[#c88712] px-5 py-4 flex items-center justify-between gap-4 transition cursor-pointer shadow-[0_2px_10px_rgba(0,0,0,0.02)]"
                        >
                          <div className="flex items-center gap-4">
                            <span className="w-9 h-9 rounded-xl bg-[#f3f5f9] text-[#3b66a8] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </span>
                            <div>
                              <h3 className="text-sm font-extrabold text-[#111315]">
                                {srv.title}
                              </h3>
                              <p className="text-xs text-[#686d76] mt-0.5">
                                {srv.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3.5 shrink-0">
                            <span className="text-xs sm:text-sm font-extrabold text-[#111315] tabular-nums">
                              {formatINR(srv.price)} {srv.priceType === 'perDay' ? '/ day' : 'flat'}
                            </span>
                            <span
                              className={`w-5 h-5 rounded flex items-center justify-center border transition ${
                                checked
                                  ? 'bg-[#111315] border-[#111315] text-white'
                                  : 'bg-white border-[#cfd2d8] text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* RIGHT COLUMN: AUTHORITATIVE INR ORDER SUMMARY */}
              <aside className="lg:col-span-5 space-y-6 lg:sticky lg:top-28">
                <form
                  onSubmit={handleCreateReservation}
                  className="bg-[#121417] text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-white/10 space-y-6"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-extrabold tracking-tight text-white">
                      Reservation Summary
                    </h2>
                    {quoteLoading && (
                      <Loader2 className="w-4 h-4 text-[#e5a828] animate-spin" />
                    )}
                  </div>

                  {quote ? (
                    <div className="space-y-3 pt-2 border-t border-white/10 text-xs sm:text-sm tabular-nums">
                      <div className="flex items-center justify-between text-gray-300">
                        <span>
                          {selectedCar.name} ({quote.days} × {formatINR(quote.dailyRate)})
                        </span>
                        <span className="font-bold text-white">
                          {formatINR(quote.baseSubtotal)}
                        </span>
                      </div>

                      {quote.dynamicAdjustments?.length > 0 && (
                        <div className="rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-[11px] space-y-0.5">
                          <p className="font-bold text-[#e5a828]">
                            Dynamic Rate: {formatINR(quote.baseDailyRate)}/d → {formatINR(quote.dailyRate)}/d ({quote.dynamicMultiplier}x)
                          </p>
                          <p className="text-gray-300">
                            {quote.dynamicAdjustments
                              .map((a) => `${a.name} (${a.percent > 0 ? `+${a.percent}` : a.percent}%)`)
                              .join(' · ')}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-gray-300">
                        <span>Protection ({quote.protectionPlan})</span>
                        <span className="font-bold text-white">
                          {formatINR(quote.protectionSubtotal)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-gray-300">
                        <span>Add-on Services</span>
                        <span className="font-bold text-white">
                          {formatINR(quote.addonsSubtotal)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-gray-300">
                        <span>Service &amp; Concierge Fee</span>
                        <span className="font-bold text-white">
                          {formatINR(quote.serviceFee)}
                        </span>
                      </div>

                      {quote.discountAmount > 0 && (
                        <div className="flex items-center justify-between text-emerald-400 font-bold">
                          <span>
                            {quote.discountSource === 'loyalty_card'
                              ? `Loyalty Card (${quote.campaignCode})`
                              : quote.discountSource === 'campaign'
                                ? `Promo (${quote.campaignCode})`
                                : `${quote.loyaltyTier || 'Member'} Loyalty Benefit`}
                          </span>
                          <span>-{formatINR(quote.discountAmount)}</span>
                        </div>
                      )}

                      <div className="pt-2 flex items-center gap-2">
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                          placeholder="Loyalty card or promo code"
                          aria-label="Loyalty card or promo code"
                          className="flex-1 bg-[#1e2126] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder:text-gray-400 focus:outline-none focus:border-[#e5a828]"
                        />
                        {appliedCampaignCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCampaignCode('');
                              setPromoInput('');
                            }}
                            className="px-3 py-2 rounded-xl border border-white/20 text-xs font-bold text-gray-200 hover:bg-white/10 cursor-pointer"
                          >
                            Clear
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAppliedCampaignCode(promoInput.trim().toUpperCase())}
                            disabled={!promoInput.trim()}
                            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-[#e5a828] hover:text-[#111315] disabled:opacity-50 text-xs font-bold text-white transition cursor-pointer"
                          >
                            Apply
                          </button>
                        )}
                      </div>

                      {myLoyaltyCards.length > 0 && !appliedCampaignCode && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {myLoyaltyCards.slice(0, 3).map((card) => (
                            <button
                              key={card._id}
                              type="button"
                              onClick={() => {
                                setPromoInput(card.code);
                                setAppliedCampaignCode(card.code);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#e5a828]/15 border border-[#e5a828]/40 text-[11px] font-bold text-[#e5a828] hover:bg-[#e5a828] hover:text-[#111315] transition cursor-pointer"
                              title={card.title}
                            >
                              {card.code}
                            </button>
                          ))}
                        </div>
                      )}

                      {quote.taxAmount > 0 && (
                        <div className="flex items-center justify-between text-gray-300">
                          <span>Tax ({quote.taxRatePercent}%)</span>
                          <span className="font-bold text-white">
                            {formatINR(quote.taxAmount)}
                          </span>
                        </div>
                      )}

                      <div className="flex items-baseline justify-between pt-3 border-t border-white/10">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
                          RENTAL TOTAL (INR)
                        </span>
                        <span className="text-xl font-extrabold text-white">
                          {formatINR(quote.rentalTotal)}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#1e2126] border border-white/10 p-3.5 text-xs space-y-2.5">
                        <div className="flex items-center justify-between text-gray-200 font-bold">
                          <span>Refundable Security Deposit</span>
                          <span>{formatINR(quote.securityDeposit)}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setPaymentPlan('full')}
                            className={`px-2.5 py-2 rounded-lg border text-left transition cursor-pointer ${
                              paymentPlan === 'full'
                                ? 'bg-[#e5a828]/15 border-[#e5a828] text-white'
                                : 'border-white/15 text-gray-300 hover:border-white/30'
                            }`}
                          >
                            <p className="text-[11px] font-extrabold">Pay Full Now</p>
                            <p className="text-[10px] text-gray-400">Rental + Deposit</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentPlan('deposit_first')}
                            className={`px-2.5 py-2 rounded-lg border text-left transition cursor-pointer ${
                              paymentPlan === 'deposit_first'
                                ? 'bg-[#e5a828]/15 border-[#e5a828] text-white'
                                : 'border-white/15 text-gray-300 hover:border-white/30'
                            }`}
                          >
                            <p className="text-[11px] font-extrabold">Deposit-First</p>
                            <p className="text-[10px] text-gray-400">Deposit now, balance at pickup</p>
                          </button>
                        </div>

                        <div className="flex items-center justify-between text-[#e5a828] font-extrabold pt-2 border-t border-white/10">
                          <span>{paymentPlan === 'deposit_first' ? 'Deposit Payable Now' : 'Total Payable at Checkout'}</span>
                          <span className="text-lg">{formatINR(quote.upfrontPayableInr ?? quote.grandTotalWithDeposit)}</span>
                        </div>
                        {paymentPlan === 'deposit_first' && (quote.remainingRentalBalanceInr || 0) > 0 && (
                          <div className="flex items-center justify-between text-amber-200 text-[11px] font-bold">
                            <span>Remaining Balance Due at Pickup</span>
                            <span>{formatINR(quote.remainingRentalBalanceInr)}</span>
                          </div>
                        )}
                        <p className="text-[11px] text-gray-300 leading-relaxed">
                          Mileage allowance: <span className="font-bold text-white">{quote.kmPerDay ?? 250} km/day</span> ({quote.allowedTotalKm ?? quote.days * 250} km total). Excess distance billed at <span className="font-bold text-white">{formatINR(quote.extraKmChargeInr ?? 12)}/km</span> on return.
                        </p>
                        <p className="text-[11px] text-gray-400 leading-relaxed">
                          FASTag & Tolls: Active FASTag included; highway tolls, state entry taxes & challans are billed at actuals on return. Unpaid return dues within 7 days are auto-deducted from your deposit after inspection.
                        </p>
                        {isAuthenticated && dlStatus && !dlStatus.eligible && (
                          <div className="rounded-lg bg-amber-500/15 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-200">
                            Driving License verification required before pickup:{' '}
                            <Link to="/dashboard" className="font-bold text-[#e5a828] underline">
                              Verify in KYC Vault
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-6 text-xs text-gray-400 border-t border-white/10">
                      {quoteLoading
                        ? 'Calculating authoritative INR quote from server...'
                        : quoteError || 'Select valid dates to calculate your quote.'}
                    </div>
                  )}

                  <label className="flex items-start gap-2.5 text-[11px] text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreementAccepted}
                      onChange={(e) => setAgreementAccepted(e.target.checked)}
                      className="mt-0.5 w-3.5 h-3.5 rounded border-gray-500 accent-[#d4961a] cursor-pointer"
                    />
                    <span>
                      I accept the{' '}
                      <Link to="/rental-agreement" className="underline text-[#e5a828] hover:text-white">
                        Rental Agreement
                      </Link>
                      ,{' '}
                      <Link to="/refund-policy" className="underline text-[#e5a828] hover:text-white">
                        24-hour cancellation policy
                      </Link>
                      , and{' '}
                      <Link to="/terms" className="underline text-[#e5a828] hover:text-white">
                        Terms &amp; Conditions
                      </Link>
                      .
                    </span>
                  </label>

                  {isAuthenticated ? (
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        quoteLoading ||
                        !quote ||
                        !isAvailableForDates ||
                        Boolean(quoteError)
                      }
                      className="w-full py-3.5 px-5 rounded-xl bg-[#d4961a] hover:bg-[#e5a828] disabled:opacity-50 disabled:cursor-not-allowed text-[#111315] text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-lg cursor-pointer"
                    >
                      <span>
                        {submitting
                          ? 'Reserving Hold...'
                          : quote
                            ? `Reserve Hold (${formatINR(quote.rentalTotal)})`
                            : 'Select Valid Dates'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <Link
                      to={loginRedirectUrl}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#d4961a] hover:bg-[#e5a828] text-[#111315] text-sm font-extrabold flex items-center justify-center gap-2 transition shadow-lg"
                    >
                      <span>Sign In to Reserve</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}

                  <p className="text-[11px] text-center text-gray-400 leading-relaxed">
                    Reservations start as a 15-minute <strong className="text-gray-200">Pending</strong> hold until Razorpay test-mode payment completes.
                  </p>
                </form>

                <div className="bg-white rounded-2xl border border-[#e6e6e1] p-5 flex items-center gap-4 shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
                  <span className="w-10 h-10 rounded-full bg-[#f4f4f1] text-[#3a3e45] flex items-center justify-center shrink-0">
                    <Headphones className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-xs font-extrabold text-[#111315]">Need help?</h3>
                    <p className="text-xs text-[#686d76]">
                      Our concierge is available for reservation support
                    </p>
                    <Link
                      to="/contact"
                      className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#b47b14] hover:underline mt-1"
                    >
                      CONTACT SUPPORT
                    </Link>
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
