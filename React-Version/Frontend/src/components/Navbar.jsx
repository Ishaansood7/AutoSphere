import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowUpRight, LogIn, LogOut, Menu, Shield, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Cars', to: '/cars' },
  { label: 'Bookings', to: '/booking' },
  { label: 'Contact us', to: '/contact' },
  { label: 'About', to: '/about' },
  { label: 'FAQ', to: '/faq' },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { pathname } = useLocation();
  const { user, isAuthenticated, isAdmin, loading, logout } = useAuth();

  if (pathname.toLowerCase().startsWith('/dashboard') || pathname.toLowerCase().startsWith('/admin')) {
    return null;
  }

  const isHome = pathname === '/';
  const accountPath = isAdmin ? '/admin' : '/dashboard';
  const displayName = user?.name ? user.name.split(' ')[0] : 'Dashboard';

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      setMobileOpen(false);
      await logout('/');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="fixed top-4 left-0 right-0 z-50 px-4 sm:px-8 lg:px-12 pointer-events-none">
      <nav
        className={`pointer-events-auto max-w-7xl mx-auto px-5 sm:px-8 py-3.5 rounded-2xl transition-all duration-300 ${
          isHome
            ? 'bg-[#060709]/35 backdrop-blur-md border border-white/15 shadow-lg'
            : 'bg-[#060709]/90 backdrop-blur-md border border-white/10 shadow-xl'
        }`}
      >
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="text-xl sm:text-2xl font-extrabold tracking-tight text-white flex items-center gap-2.5 shrink-0"
          >
            <img
              src="/Assets/Img/icon.ico"
              alt="AutoSphere logo"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-contain"
            />
            <span>
              Auto<span className="text-[var(--brand-gold-bright)]">Sphere</span>
            </span>
          </Link>

          <ul className="hidden lg:flex items-center gap-7">
            {NAV_LINKS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `text-sm font-semibold transition-colors duration-200 ${
                      isActive
                        ? 'text-[var(--brand-gold-bright)]'
                        : 'text-white hover:text-[var(--brand-gold)]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
            {!loading && isAuthenticated && (
              <li>
                <NavLink
                  to="/my-bookings"
                  className={({ isActive }) =>
                    `text-sm font-semibold transition-colors duration-200 ${
                      isActive
                        ? 'text-[var(--brand-gold-bright)]'
                        : 'text-white hover:text-[var(--brand-gold)]'
                    }`
                  }
                >
                  My Bookings
                </NavLink>
              </li>
            )}
          </ul>

          {/* Desktop Action Buttons */}
          <div className="hidden lg:flex items-center gap-3">
            {!loading && isAuthenticated ? (
              <>
                <Link
                  to={accountPath}
                  className="inline-flex items-center gap-2.5 bg-white hover:bg-gray-100 text-[var(--dark-panel)] text-sm font-bold pl-4 pr-1.5 py-1.5 rounded-full shadow-sm transition"
                >
                  <span className="max-w-[120px] truncate">{displayName}</span>
                  <span className="w-7 h-7 rounded-full bg-[var(--brand-gold-bg)] border border-[var(--brand-gold)]/30 text-[var(--brand-gold)] flex items-center justify-center">
                    {isAdmin ? <Shield className="w-3.5 h-3.5" /> : <User className="w-4 h-4" />}
                  </span>
                </Link>

                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  aria-label="Log out"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-2 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{loggingOut ? '...' : 'Logout'}</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 bg-white hover:bg-gray-100 text-[var(--dark-panel)] text-sm font-bold pl-4 pr-3 py-2 rounded-full shadow-sm transition"
              >
                <LogIn className="w-4 h-4 text-[var(--brand-gold)]" />
                <span>Sign In</span>
              </Link>
            )}

            <Link
              to="/booking"
              className="group inline-flex items-center gap-2.5 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold pl-5 pr-2.5 py-2 rounded-xl border border-white/15 transition"
            >
              <span>Book Now!</span>
              <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 group-hover:bg-white group-hover:text-[var(--dark-panel)] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle menu"
            className="lg:hidden p-2 rounded-xl text-white hover:bg-white/10 transition cursor-pointer"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileOpen && (
          <div className="lg:hidden mt-4 pt-4 border-t border-white/15 space-y-4">
            <ul className="flex flex-col gap-2.5">
              {NAV_LINKS.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block px-3 py-2 rounded-xl text-sm font-semibold transition ${
                        isActive
                          ? 'bg-[var(--brand-gold)]/20 text-[var(--brand-gold-bright)]'
                          : 'text-gray-200 hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
              {!loading && isAuthenticated && (
                <li>
                  <NavLink
                    to="/my-bookings"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block px-3 py-2 rounded-xl text-sm font-semibold transition ${
                        isActive
                          ? 'bg-[var(--brand-gold)]/20 text-[var(--brand-gold-bright)]'
                          : 'text-gray-200 hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    My Bookings
                  </NavLink>
                </li>
              )}
            </ul>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {!loading && isAuthenticated ? (
                <>
                  <Link
                    to={accountPath}
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex items-center gap-2.5 bg-white text-[var(--dark-panel)] text-sm font-bold pl-4 pr-1.5 py-1.5 rounded-full shadow-sm"
                  >
                    <span className="max-w-[120px] truncate">{displayName}</span>
                    <span className="w-7 h-7 rounded-full bg-[var(--brand-gold-bg)] text-[var(--brand-gold)] flex items-center justify-center">
                      {isAdmin ? <Shield className="w-3.5 h-3.5" /> : <User className="w-4 h-4" />}
                    </span>
                  </Link>

                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-white/15 px-3.5 py-2 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{loggingOut ? 'Logging out...' : 'Logout'}</span>
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center gap-2 bg-white text-[var(--dark-panel)] text-sm font-bold px-4 py-2 rounded-full shadow-sm"
                >
                  <LogIn className="w-4 h-4 text-[var(--brand-gold)]" />
                  <span>Sign In</span>
                </Link>
              )}

              <Link
                to="/booking"
                onClick={() => setMobileOpen(false)}
                className="group inline-flex items-center gap-2.5 bg-[var(--dark-panel)] hover:bg-[var(--brand-gold)] text-white text-sm font-semibold pl-5 pr-2.5 py-2 rounded-xl border border-white/15 transition"
              >
                <span>Book Now!</span>
                <span className="w-7 h-7 rounded-full border border-white/25 bg-white/10 flex items-center justify-center">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}
