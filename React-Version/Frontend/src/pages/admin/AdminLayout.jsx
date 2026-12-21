import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Award,
  BadgeCheck,
  CalendarCheck,
  Car,
  CreditCard,
  FileClock,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const ADMIN_NAV_ITEMS = [
  { to: '/admin', end: true, label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/fleet', label: 'Fleet Management', icon: Car },
  { to: '/admin/hubs', label: 'Hubs & GPS', icon: MapPin },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarCheck },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/messages', label: 'Contact Inbox', icon: Mail },
  { to: '/admin/payments', label: 'Payments & Refunds', icon: CreditCard },
  { to: '/admin/kyc', label: 'KYC Review', icon: BadgeCheck },
  { to: '/admin/loyalty', label: 'Loyalty Cards', icon: Award },
  { to: '/admin/pricing', label: 'Dynamic Pricing', icon: TrendingUp },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileClock },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNav =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end ? pathname === item.to : pathname.startsWith(item.to)
    ) || ADMIN_NAV_ITEMS[0];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout('/');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-[#111315] flex flex-col lg:flex-row">
      {/* Mobile top bar */}
      <div className="lg:hidden bg-[#111315] text-white px-4 py-3 flex items-center justify-between border-b border-white/10">
        <Link to="/" className="text-lg font-extrabold tracking-tight text-white">
          Auto<span className="text-[#e5b33b]">Sphere</span>{' '}
          <span className="text-xs font-semibold text-[#e5b33b] ml-1">Admin</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle admin menu"
          className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } lg:flex w-full lg:w-68 bg-[#111315] text-white p-5 flex-col justify-between shrink-0 lg:sticky lg:top-0 lg:h-screen overflow-y-auto`}
      >
        <div className="space-y-6">
          <div className="hidden lg:flex items-center justify-between">
            <Link to="/" className="text-xl font-extrabold tracking-tight text-white">
              Auto<span className="text-[#e5b33b]">Sphere</span>
            </Link>
            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#b58918]/20 text-[#e5b33b] border border-[#b58918]/40">
              Admin
            </span>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#e5b33b] shrink-0" />
              <p className="text-sm font-bold text-white truncate">{user?.name || 'Administrator'}</p>
            </div>
            <p className="text-xs text-gray-400 truncate">{user?.email}</p>
          </div>

          <nav aria-label="Admin navigation" className="space-y-1.5">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition ${
                      isActive
                        ? 'bg-[#b58918] text-white shadow-sm'
                        : 'text-gray-300 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="pt-6 mt-6 border-t border-white/10 space-y-2.5">
          <Link
            to="/dashboard"
            className="w-full inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Customer Dashboard</span>
          </Link>

          <Link
            to="/"
            className="w-full inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition"
          >
            <Home className="w-4 h-4" />
            <span>Public Site</span>
          </Link>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#ef4444] hover:bg-[#dc2626] disabled:opacity-60 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#e5e7eb] px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#b58918]">
              Operations Console
            </p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#111315]">
              {activeNav.label}
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-600">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
              RBAC Protected
            </span>
            <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-semibold">
              INR Ledger
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
