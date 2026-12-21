import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  Car,
  CreditCard,
  FileClock,
  IndianRupee,
  Mail,
  RefreshCw,
  Users,
} from 'lucide-react';
import { getAdminStats } from '../../services/adminServices';
import { formatINR, formatLocalDateTime, formatUTCDate } from '../../utils/formatters';

export default function Overview() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStats = useCallback(async () => {
    const data = await getAdminStats();
    return data.stats;
  }, []);

  const loadStats = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchStats();
      setStats(next);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load admin overview metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const next = await fetchStats();
        if (active) {
          setStats(next);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load admin overview metrics');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchStats]);

  if (loading && !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-32 rounded-3xl bg-white border border-[#e5e7eb] animate-pulse p-5"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-[#111315]">Live Fleet & Revenue Overview</h2>
          <p className="text-sm text-gray-600">
            All metrics are aggregated directly from MongoDB booking, fleet, user, and Razorpay records.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#d1d5db] hover:bg-gray-50 text-xs font-bold text-[#111315] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center gap-3 text-sm text-red-700 font-semibold">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {stats && (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Net Collected Revenue
                </span>
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                  <IndianRupee className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#111315]">
                {formatINR(stats.payments?.netRevenueInr || 0)}
              </p>
              <p className="text-xs text-gray-500">
                Gross {formatINR(stats.payments?.grossRevenueInr || 0)} · Refunded{' '}
                {formatINR(stats.payments?.refundedInr || 0)}
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Fleet Readiness
                </span>
                <span className="p-2 rounded-xl bg-amber-50 text-[#b58918]">
                  <Car className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#111315]">
                {stats.fleet?.available || 0}{' '}
                <span className="text-sm font-bold text-gray-500">
                  / {stats.fleet?.total || 0} available
                </span>
              </p>
              <p className="text-xs text-gray-500">
                {stats.fleet?.currentlyOnTrip || 0} on active trip · {stats.fleet?.maintenance || 0}{' '}
                maintenance · {stats.fleet?.retired || 0} retired
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Bookings Pipeline
                </span>
                <span className="p-2 rounded-xl bg-blue-50 text-blue-700">
                  <CalendarCheck className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#111315]">
                {stats.bookings?.total || 0}
              </p>
              <p className="text-xs text-gray-500">
                {stats.bookings?.confirmed || 0} confirmed · {stats.bookings?.active || 0} active ·{' '}
                {stats.bookings?.upcoming7Days || 0} starting in 7d
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Accounts & Inbox
                </span>
                <span className="p-2 rounded-xl bg-purple-50 text-purple-700">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#111315]">
                {stats.users?.total || 0}{' '}
                <span className="text-sm font-bold text-gray-500">users</span>
              </p>
              <p className="text-xs text-gray-500">
                {stats.users?.active || 0} active · {stats.messages?.openCount || 0} open messages
              </p>
            </div>
          </div>

          {/* Quick Operations Links */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Link
              to="/admin/fleet"
              className="bg-white hover:border-[#b58918] rounded-2xl border border-[#e5e7eb] p-4 flex items-center justify-between transition"
            >
              <span className="flex items-center gap-2.5 text-sm font-bold">
                <Car className="w-4 h-4 text-[#b58918]" />
                <span>Manage Fleet</span>
              </span>
              <ArrowRight className="w-4 h-4 text-gray-400" />
            </Link>
            <Link
              to="/admin/bookings"
              className="bg-white hover:border-[#b58918] rounded-2xl border border-[#e5e7eb] p-4 flex items-center justify-between transition"
            >
              <span className="flex items-center gap-2.5 text-sm font-bold">
                <CalendarCheck className="w-4 h-4 text-blue-600" />
                <span>Review Bookings</span>
              </span>
              <ArrowRight className="w-4 h-4 text-gray-400" />
            </Link>
            <Link
              to="/admin/messages"
              className="bg-white hover:border-[#b58918] rounded-2xl border border-[#e5e7eb] p-4 flex items-center justify-between transition"
            >
              <span className="flex items-center gap-2.5 text-sm font-bold">
                <Mail className="w-4 h-4 text-amber-600" />
                <span>Inbox ({stats.messages?.openCount || 0})</span>
              </span>
              <ArrowRight className="w-4 h-4 text-gray-400" />
            </Link>
            <Link
              to="/admin/payments"
              className="bg-white hover:border-[#b58918] rounded-2xl border border-[#e5e7eb] p-4 flex items-center justify-between transition"
            >
              <span className="flex items-center gap-2.5 text-sm font-bold">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Payments ({stats.payments?.total || 0})</span>
              </span>
              <ArrowRight className="w-4 h-4 text-gray-400" />
            </Link>
          </div>

          {/* Two-column activity feed */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-3xl border border-[#e5e7eb] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[#111315]">Recent Bookings</h3>
                <Link
                  to="/admin/bookings"
                  className="text-xs font-bold text-[#b58918] hover:underline"
                >
                  View All
                </Link>
              </div>
              {stats.recentBookings?.length ? (
                <div className="divide-y divide-gray-100">
                  {stats.recentBookings.map((b) => (
                    <div key={b._id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#111315] truncate">
                          {b.vehicle?.name || 'Vehicle'}{' '}
                          <span className="font-mono text-xs text-gray-500">
                            {b.vehicle?.registrationNumber || ''}
                          </span>
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {b.user?.name || 'Customer'} · {formatUTCDate(b.pickupDate)} →{' '}
                          {formatUTCDate(b.returnDate)}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-sm font-extrabold text-[#111315]">
                          {formatINR(b.totalPrice)}
                        </p>
                        <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                          {b.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 py-4">No bookings recorded yet.</p>
              )}
            </section>

            <section className="bg-white rounded-3xl border border-[#e5e7eb] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[#111315] flex items-center gap-2">
                  <FileClock className="w-4 h-4 text-[#b58918]" />
                  <span>Recent Audit Logs</span>
                </h3>
                <Link
                  to="/admin/audit-logs"
                  className="text-xs font-bold text-[#b58918] hover:underline"
                >
                  Inspect Full Trail
                </Link>
              </div>
              {stats.recentAuditLogs?.length ? (
                <div className="divide-y divide-gray-100">
                  {stats.recentAuditLogs.map((log) => (
                    <div key={log._id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-bold text-[#111315]">
                          {log.action}
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {log.entityType} ({String(log.entityId).slice(-6).toUpperCase()}) · by{' '}
                          {log.actor?.email || log.actorEmail || 'Admin'}
                        </p>
                      </div>
                      <span className="text-[11px] text-gray-500 shrink-0 tabular-nums">
                        {formatLocalDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 py-4">
                  No admin audit events recorded yet. Mutations made here appear automatically.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
