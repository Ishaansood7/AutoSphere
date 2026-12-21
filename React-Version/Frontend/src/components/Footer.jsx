import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import api from '../services/api';

const EXPLORE_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Our Fleet', to: '/cars' },
  { label: 'Bookings', to: '/booking' },
  { label: 'About Us', to: '/about' },
];

const SUPPORT_LINKS = [
  { label: 'Contact Us', to: '/contact' },
  { label: 'FAQs', to: '/faq' },
  { label: 'Terms & Conditions', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Refund Policy', to: '/refund-policy' },
  { label: 'Rental Agreement', to: '/rental-agreement' },
  { label: 'Accessibility', to: '/accessibility' },
];

export default function Footer() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [subError, setSubError] = useState('');

  const handleSubscribe = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setSubError('');
    try {
      await api.post('/growth/newsletter', { email: trimmed });
      setSubscribed(true);
      setEmail('');
    } catch (err) {
      setSubError(err?.response?.data?.message || err.message || 'Could not subscribe right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-[var(--dark-panel)] text-white border-t border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10">
        {/* Top Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">
          {/* BrandInfo Section — Kept Exact Same */}
          
          <div className="lg:col-span-4 space-y-5">
            <div className="flex items-center gap-2.5">
              <img
                src="/Assets/Img/icon.ico"
                alt="AutoSphere logo"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-8 h-8 rounded-lg object-contain"
              />
              <span className="text-2xl font-extrabold tracking-tight text-white">
                Auto<span className="text-[var(--brand-gold-bright)]">Sphere</span>
              </span>
            </div>

            <p className="text-sm text-gray-300 leading-relaxed max-w-sm">
              Experience the freedom of seamless travel with AutoSphere. Excellence in motion, delivering luxury mobility solutions tailored for your premium journeys.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <Link
                to="/contact"
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-[var(--brand-gold)] border border-white/10 font-bold text-gray-200 hover:text-white transition"
              >
                Ludhiana Hub
              </Link>
              <Link
                to="/contact"
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-[var(--brand-gold)] border border-white/10 font-bold text-gray-200 hover:text-white transition"
              >
                Chandigarh Lounge
              </Link>
            </div>
          </div>

          {/* Explore Links */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--brand-gold-bright)]">
              Explore
            </h3>
            <ul className="space-y-2.5">
              {EXPLORE_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-sm text-gray-300 hover:text-[var(--brand-gold-bright)] transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support Links */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--brand-gold-bright)]">
              Support
            </h3>
            <ul className="space-y-2.5">
              {SUPPORT_LINKS.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="text-sm text-gray-300 hover:text-[var(--brand-gold-bright)] transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Stay Updated Newsletter */}
          <div className="lg:col-span-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--brand-gold-bright)]">
              Stay Updated
            </h3>
            <p className="text-sm text-gray-300 leading-relaxed">
              Subscribe to our exclusive inner circle newsletter for offers and new arrivals.
            </p>

            <form
              onSubmit={handleSubscribe}
              className="flex items-center bg-white/5 border border-white/15 focus-within:border-[var(--brand-gold-bright)] rounded-xl p-1.5 transition"
            >
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (subscribed) setSubscribed(false);
                }}
                placeholder="name@premium.com"
                required
                className="w-full bg-transparent px-3 py-2 text-sm text-white placeholder:text-gray-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                aria-label="Subscribe"
                className="group inline-flex items-center gap-2.5 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] disabled:opacity-60 text-white text-sm font-semibold pl-3 pr-3 py-3 rounded-xl border border-white/15 transition cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </form>

            {subError && (
              <p className="text-xs font-semibold text-red-400">{subError}</p>
            )}
            {subscribed && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-gold-bright)]">
                <CheckCircle2 className="w-4 h-4" /> Subscribed to AutoSphere updates!
              </p>
            )}
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400 tracking-wide">
          <p>© 2026 AUTOSPHERE MOBILITY PVT. LTD. (PRE-LAUNCH). ALL RIGHTS RESERVED.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/accessibility" className="hover:text-white transition">
              Accessibility
            </Link>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('autosphere:open-cookie-preferences'))}
              className="hover:text-white underline cursor-pointer transition"
            >
              Cookie Preferences
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}