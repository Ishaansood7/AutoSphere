import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  Calendar,
  Car,
  Flame,
  Fuel,
  Gauge,
  Headphones,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import HeroSection from "../components/HeroSection";
import BrandMarquee from "../components/BrandMarquee";
import { getAllVehicles } from "../services/vehicleServices";
import { formatINR, resolveMediaUrl } from "../utils/formatters";

export default function Home() {
  const navigate = useNavigate();
  const carouselRef = useRef(null);

  const [featuredCars, setFeaturedCars] = useState([]);
  const [fleetLoading, setFleetLoading] = useState(true);
  const [fleetError, setFleetError] = useState("");

  const [location, setLocation] = useState("");
  const [carType, setCarType] = useState("All");
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");

  const fetchFeaturedCars = useCallback(async () => {
    const data = await getAllVehicles({ limit: 8 });
    return Array.isArray(data) ? data : data?.vehicles || [];
  }, []);

  const retryLoadCars = async () => {
    setFleetLoading(true);
    setFleetError("");
    try {
      const list = await fetchFeaturedCars();
      setFeaturedCars(list);
    } catch (err) {
      setFleetError(err?.response?.data?.message || "Could not load live fleet.");
    } finally {
      setFleetLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchFeaturedCars();
        if (active) {
          setFeaturedCars(list);
          setFleetError("");
        }
      } catch (err) {
        if (active) {
          setFleetError(err?.response?.data?.message || "Could not load live fleet.");
        }
      } finally {
        if (active) setFleetLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchFeaturedCars]);

  const scrollCarousel = (direction) => {
    const el = carouselRef.current;
    if (!el) return;
    const step = Math.max(320, el.clientWidth * 0.75);
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (location.trim()) params.set("location", location.trim());
    if (carType && carType !== "All") params.set("type", carType);
    if (pickupDate) params.set("pickup", pickupDate);
    if (returnDate) params.set("return", returnDate);
    navigate(`/cars?${params.toString()}`);
  };

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#111315]">
      <HeroSection
        badge="Book. Drive. Repeat."
        title="Efficiency Meets Luxury Ride at"
        highlight="AutoSphere"
        description="Simple, fast, and transparent INR self-drive rentals across our Ludhiana and Chandigarh hubs with live server-verified availability and online checkout."
        videoSrc="/Assets/Videos/video_1.mp4"
        imageSrc="/Assets/Img/front-page.webp"
        ctaLabel="Browse Live Fleet"
        ctaTo="/cars"
      />

      <div className="w-full">
        {/* FLOATING QUICK SEARCH BAR */}
        <section
          aria-label="Quick vehicle search"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-12 relative z-20"
        >
          <form
            onSubmit={handleSearch}
            className="bg-[var(--card-white)] rounded-2xl shadow-xl border border-[var(--border-light)] p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
          >
            <div>
              <label
                htmlFor="home-car-type"
                className="block text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1.5"
              >
                Car Type
              </label>
              <div className="relative">
                <Car className="w-4 h-4 text-[var(--brand-gold)] absolute left-3.5 top-3.5 pointer-events-none" />
                <select
                  id="home-car-type"
                  value={carType}
                  onChange={(e) => setCarType(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-main)] border border-[var(--border-light)] rounded-xl text-sm text-[var(--text-black)] focus:outline-none focus:border-[var(--brand-gold)] cursor-pointer"
                >
                  <option value="All">All Types</option>
                  <option value="Sedan">Sedan</option>
                  <option value="SUV">SUV</option>
                  <option value="Electric">Electric</option>
                  <option value="Luxury">Luxury</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="home-pickup-location"
                className="block text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1.5"
              >
                Pickup Location
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[var(--brand-gold)] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  id="home-pickup-location"
                  type="text"
                  placeholder="Ludhiana or Chandigarh..."
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-main)] border border-[var(--border-light)] rounded-xl text-sm focus:outline-none focus:border-[var(--brand-gold)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="home-pickup-date"
                className="block text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1.5"
              >
                Pickup Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[var(--brand-gold)] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  id="home-pickup-date"
                  type="date"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-main)] border border-[var(--border-light)] rounded-xl text-sm focus:outline-none focus:border-[var(--brand-gold)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="home-return-date"
                className="block text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1.5"
              >
                Return Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[var(--brand-gold)] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  id="home-return-date"
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-main)] border border-[var(--border-light)] rounded-xl text-sm focus:outline-none focus:border-[var(--brand-gold)]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white font-semibold py-2.5 px-6 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Find Cars</span>
            </button>
          </form>
        </section>

        {/* LIVE FEATURED FLEET CAROUSEL */}
        <section className="py-12 sm:py-20 bg-[var(--bg-main)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[var(--brand-gold-bg)] border border-[var(--brand-gold)]/25 text-[var(--brand-gold)] text-xs font-bold uppercase tracking-widest">
                  <Flame className="w-3.5 h-3.5" /> Live Inventory
                </span>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-[var(--text-black)] tracking-tight">
                  Featured Fleet Ready to Reserve
                </h2>
                <p className="text-sm sm:text-base text-[var(--text-muted)] max-w-xl">
                  Real-time daily INR rates and vehicles synced directly from our fleet database.
                </p>
              </div>

              <div className="flex items-center gap-3 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => scrollCarousel(-1)}
                  aria-label="Previous fleet vehicles"
                  className="w-11 h-11 rounded-xl bg-[var(--card-white)] hover:bg-[var(--dark-panel)] text-[var(--text-black)] hover:text-white border border-[var(--border-light)] flex items-center justify-center transition shadow-sm cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCarousel(1)}
                  aria-label="Next fleet vehicles"
                  className="w-11 h-11 rounded-xl bg-[var(--card-white)] hover:bg-[var(--dark-panel)] text-[var(--text-black)] hover:text-white border border-[var(--border-light)] flex items-center justify-center transition shadow-sm cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {fleetLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-80 rounded-3xl border border-[var(--border-light)] bg-[var(--card-white)] animate-pulse"
                  />
                ))}
              </div>
            ) : fleetError ? (
              <div className="bg-[var(--card-white)] rounded-3xl border border-red-200 p-8 text-center space-y-4">
                <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
                <p className="text-sm font-semibold text-red-700">{fleetError}</p>
                <button
                  type="button"
                  onClick={retryLoadCars}
                  className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Loading Fleet</span>
                </button>
              </div>
            ) : featuredCars.length === 0 ? (
              <div className="bg-[var(--card-white)] rounded-3xl border border-[var(--border-light)] p-10 text-center space-y-3">
                <p className="text-base font-extrabold text-[var(--text-black)]">
                  No vehicles currently listed
                </p>
                <p className="text-sm text-[var(--text-muted)]">
                  Browse the full fleet catalog or contact support for upcoming availability.
                </p>
              </div>
            ) : (
              <div
                ref={carouselRef}
                className="flex gap-6 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {featuredCars.map((car) => {
                  const id = car._id || car.id;
                  return (
                    <div
                      key={id}
                      className="snap-start shrink-0 w-[85%] sm:w-[47%] lg:w-[31.8%] bg-[var(--card-white)] rounded-3xl border border-[var(--border-light)] shadow-sm overflow-hidden flex flex-col justify-between transition hover:border-[var(--brand-gold)]/50 hover:shadow-md"
                    >
                      <div>
                        <div className="relative h-48 bg-[var(--dark-panel)] overflow-hidden">
                          <img
                            src={resolveMediaUrl(car.image || "/Assets/Img/front-page.webp")}
                            alt={`${car.brand} ${car.name}`}
                            className="w-full h-full object-cover object-center transition-transform duration-300 hover:scale-105"
                          />
                          <span className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full bg-[#060709]/80 backdrop-blur-sm border border-white/15 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-gold-bright)]">
                            {car.category}
                          </span>
                        </div>

                        <div className="p-6 space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                {car.brand}
                              </p>
                              <h3 className="text-lg font-extrabold text-[var(--text-black)] mt-0.5">
                                {car.name}
                              </h3>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <span className="text-lg font-extrabold text-[var(--text-black)]">
                                {formatINR(car.pricePerDay)}
                              </span>
                              <span className="block text-xs text-[var(--text-muted)]">/ day</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-light)] text-xs font-semibold text-[var(--text-black)]">
                            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-2.5 py-2 rounded-xl">
                              <Users className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
                              <span>{car.seats} Seats</span>
                            </div>
                            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-2.5 py-2 rounded-xl">
                              <Gauge className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
                              <span>{car.transmission}</span>
                            </div>
                            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-2.5 py-2 rounded-xl">
                              <Fuel className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
                              <span>{car.fuelType || car.fuel}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="px-6 pb-6">
                        <Link
                          to={`/booking?car=${encodeURIComponent(id)}`}
                          className="group w-full inline-flex items-center justify-between bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold pl-5 pr-2.5 py-2.5 rounded-xl border border-white/15 transition"
                        >
                          <span>Reserve Vehicle</span>
                          <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 group-hover:bg-white group-hover:text-[var(--dark-panel)] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <BrandMarquee />

        {/* WHY CHOOSE US */}
        <section className="py-10 bg-[var(--bg-main)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[var(--text-black)]">
                Why Drivers Choose AutoSphere
              </h2>
              <p className="text-[var(--text-muted)] mt-3 text-sm sm:text-base">
                Transparent INR pricing, server-verified date availability, and direct concierge support across Punjab.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-5">
                <img
                  src="/Assets/Img/image.png"
                  alt="Premium Sedan Showcase"
                  className="w-full h-auto object-contain rounded-2xl"
                />
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="bg-[var(--card-white)] p-6 rounded-2xl border border-[var(--border-light)] shadow-sm">
                  <div className="w-11 h-11 bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] rounded-xl flex items-center justify-center mb-4">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-black)] mb-1.5">
                    Concierge Support Desk
                  </h3>
                  <p className="text-sm text-[var(--text-muted)]">
                    Direct support by phone and tracked contact inbox during operating hours.
                  </p>
                </div>

                <div className="bg-[var(--card-white)] p-6 rounded-2xl border border-[var(--border-light)] shadow-sm">
                  <div className="w-11 h-11 bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] rounded-xl flex items-center justify-center mb-4">
                    <BadgeIndianRupee className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-black)] mb-1.5">
                    Transparent INR Quotes
                  </h3>
                  <p className="text-sm text-[var(--text-muted)]">
                    Every protection plan, add-on, service fee, and refundable deposit is itemized before checkout.
                  </p>
                </div>

                <div className="bg-[var(--card-white)] p-6 rounded-2xl border border-[var(--border-light)] shadow-sm">
                  <div className="w-11 h-11 bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] rounded-xl flex items-center justify-center mb-4">
                    <Navigation className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-black)] mb-1.5">
                    Ludhiana &amp; Chandigarh Hubs
                  </h3>
                  <p className="text-sm text-[var(--text-muted)]">
                    Flexible pickup and drop-off scheduling across both Punjab hubs.
                  </p>
                </div>

                <div className="bg-[var(--card-white)] p-6 rounded-2xl border border-[var(--border-light)] shadow-sm">
                  <div className="w-11 h-11 bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] rounded-xl flex items-center justify-center mb-4">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-black)] mb-1.5">
                    Protected Booking Holds
                  </h3>
                  <p className="text-sm text-[var(--text-muted)]">
                    Dates lock for 15 minutes at checkout with double-booking prevention and digital invoices.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
