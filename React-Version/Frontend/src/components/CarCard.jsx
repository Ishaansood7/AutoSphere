import { Link } from 'react-router-dom';
import { ArrowUpRight, Fuel, Gauge, Users } from 'lucide-react';
import { formatINR, resolveMediaUrl } from '../utils/formatters';

export default function CarCard({ car }) {
  return (
    <article className="bg-[var(--card-white)] rounded-3xl border border-[var(--border-light)] shadow-sm overflow-hidden flex flex-col justify-between transition hover:border-[var(--brand-gold)]/50 hover:shadow-md">
      <div>
        {/* Vehicle Image */}
        <div className="relative h-52 bg-[var(--dark-panel)] overflow-hidden">
          <img
            src={resolveMediaUrl(car.image)}
            alt={`${car.brand} ${car.name}`}
            className="w-full h-full object-cover object-center transition-transform duration-300 hover:scale-105"
          />
          <span className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full bg-[#060709]/80 backdrop-blur-sm border border-white/15 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-gold-bright)]">
            {car.category}
          </span>
        </div>

        {/* Title & Daily Rate */}
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {car.brand}
              </p>
              <h2 className="text-xl font-extrabold text-[var(--text-black)] mt-0.5">
                {car.name}
              </h2>
            </div>

            <div className="text-right shrink-0 tabular-nums">
              <span className="text-xl font-extrabold text-[var(--text-black)]">
                {formatINR(car.pricePerDay)}
              </span>
              <span className="block text-xs text-[var(--text-muted)]">/ day</span>
            </div>
          </div>

          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            {car.summary}
          </p>

          {/* Key Specs */}
          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[var(--border-light)] text-xs text-[var(--text-black)] font-semibold">
            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-3 py-2 rounded-xl">
              <Users className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
              <span>{car.seats} Seats</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-3 py-2 rounded-xl">
              <Gauge className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
              <span>{car.transmission}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[var(--bg-main)] px-3 py-2 rounded-xl">
              <Fuel className="w-3.5 h-3.5 text-[var(--brand-gold)] shrink-0" />
              <span>{car.fuel}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Card Action */}
      <div className="px-6 pb-6 pt-1">
        <Link
          to="/booking"
          state={{ selectedCar: car }}
          className="group w-full inline-flex items-center justify-between bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold pl-5 pr-2.5 py-2.5 rounded-xl border border-white/15 transition"
        >
          <span>Select Vehicle</span>
          <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 group-hover:bg-white group-hover:text-[var(--dark-panel)] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </Link>
      </div>
    </article>
  );
}