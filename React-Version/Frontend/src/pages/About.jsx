import { Link } from "react-router-dom";
import {
  ShieldCheck,
  Clock,
  Award,
  ArrowUpRight,
  Car,
  MapPin,
} from "lucide-react";
import HeroSection from "../components/HeroSection";

const HIGHLIGHTS = [
  { label: "Transparent Pricing", value: "100% INR", icon: Award },
  { label: "Punjab Service Hubs", value: "2 Cities", icon: MapPin },
  { label: "Hold Protection Window", value: "15 Min", icon: Clock },
  { label: "Booking & Tax Invoices", value: "Digital", icon: Car },
];

const VALUES = [
  {
    title: "Zero Paperwork Friction",
    description:
      "From instant vehicle selection to digital confirmation, every step is engineered to get you behind the wheel in minutes.",
    icon: Clock,
  },
  {
    title: "Inspected Fleet Readiness",
    description:
      "Every sedan, SUV, and electric vehicle undergoes a multi-point safety check before handover.",
    icon: ShieldCheck,
  },
  {
    title: "Transparent Daily Rates",
    description:
      "No hidden surcharges or last-minute surprises—what you see on the listing is exactly what you pay at checkout.",
    icon: Award,
  },
];

export default function About() {
  return (
    <div className="w-full bg-[var(--bg-main)]">
      {/* 1. PAGE HERO BANNER (Matching Home.jsx white frame & dimensions) */}
      <HeroSection
        badge="Our Story"
        title="Redefining Modern Mobility at"
        highlight="AutoSphere"
        description="Built to bridge executive-grade comfort with effortless digital booking, AutoSphere turns every business trip, weekend getaway, and daily commute into a refined driving experience."
        imageSrc="/Assets/Img/about_1.avif"
        imageAlt="About AutoSphere"
      />

      {/* 2. HIGHLIGHTS STRIP */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 relative z-20">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="bg-[var(--card-white)] rounded-2xl p-6 border border-[var(--border-light)] shadow-sm flex items-center gap-4"
              >
                <div className="w-12 h-12 rounded-xl bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] flex items-center justify-center shrink-0">
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-extrabold text-[var(--text-black)]">
                    {item.value}
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-muted)] mt-0.5">
                    {item.label}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. MISSION & FLEET SHOWCASE */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--brand-gold)]">
              Why AutoSphere Exists
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[var(--text-black)] leading-tight">
              Engineered for Drivers Who Value Time &amp; Comfort
            </h2>
            <p className="text-[var(--text-muted)] text-sm sm:text-base leading-relaxed">
              Traditional car rentals bury drivers in counter queues, unclear
              insurance add-ons, and outdated paperwork. We designed AutoSphere
              from the ground up to eliminate that friction.
            </p>
            <p className="text-[var(--text-muted)] text-sm sm:text-base leading-relaxed">
              Whether you need a fuel-efficient daily sedan, a spacious 7-seater
              SUV for family travel, or a luxury performance coupe for a special
              occasion, our fleet is maintained to showroom standards and backed
              by 24/7 support.
            </p>

            <div className="pt-3">
              <Link
                to="/faq"
                className="group inline-flex items-center gap-2.5 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-bold pl-6 pr-2.5 py-2.5 rounded-xl transition"
              >
                <span>Read Rental FAQs</span>
                <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 group-hover:bg-white group-hover:text-[var(--dark-panel)] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-3xl bg-[var(--card-white)] p-6 sm:p-8 border border-[var(--border-light)] shadow-sm">
              <img
                src="/Assets/Img/about_2.webp"
                alt="AutoSphere Fleet Showcase"
                className="w-full h-auto object-contain rounded-2xl"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4. CORE VALUES */}
      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-extrabold text-[var(--text-black)]">
              Our Core Standards
            </h2>
            <p className="text-[var(--text-muted)] mt-2 text-sm sm:text-base">
              Three principles that guide every vehicle handover and customer
              interaction.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {VALUES.map((val) => {
              const Icon = val.icon;
              return (
                <div
                  key={val.title}
                  className="bg-[var(--card-white)] rounded-2xl p-7 border border-[var(--border-light)] shadow-sm"
                >
                  <div className="w-12 h-12 rounded-xl bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] flex items-center justify-center mb-5">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-extrabold text-[var(--text-black)] mb-2">
                    {val.title}
                  </h3>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    {val.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
