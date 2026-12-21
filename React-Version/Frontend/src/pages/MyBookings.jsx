import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  Car,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import PaymentStep from '../components/PaymentStep';
import {
  cancelBooking,
  extendBooking,
  getBookingDamageReport,
  getBookingExtensionQuote,
  getBookingTelemetry,
  getMyBookings,
} from '../services/bookingServices';
import {
  addDaysToUtcDateInput,
  formatINR,
  formatLocalDateTime,
  resolveMediaUrl,
  formatUTCDate,
  toUtcDateInputValue,
} from '../utils/formatters';

const STATUS_FILTERS = ['All', 'Pending', 'Confirmed', 'Active', 'Completed', 'Cancelled'];

const STATUS_BADGE_STYLES = {
  Pending: 'bg-amber-100 text-amber-900',
  Confirmed: 'bg-emerald-100 text-emerald-800',
  Active: 'bg-blue-100 text-blue-800',
  Completed: 'bg-gray-100 text-gray-800',
  Cancelled: 'bg-red-100 text-red-800',
};

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loadedTick, setLoadedTick] = useState(0);
  const [reloadTick, setReloadTick] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [cancellingId, setCancellingId] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const [extendingId, setExtendingId] = useState(null);
  const [extendDate, setExtendDate] = useState('');
  const [extendQuoteState, setExtendQuoteState] = useState({ loading: false, quote: null, available: true, error: '' });
  const [extendSubmitting, setExtendSubmitting] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [payingBalanceId, setPayingBalanceId] = useState(null);
  const [telemetryMap, setTelemetryMap] = useState({});
  const [damageMap, setDamageMap] = useState({});

  const toggleDamageView = async (bookingId) => {
    const current = damageMap[bookingId];
    if (current?.open) {
      setDamageMap((prev) => ({ ...prev, [bookingId]: { ...current, open: false } }));
      return;
    }
    setDamageMap((prev) => ({
      ...prev,
      [bookingId]: { open: true, loading: true, data: current?.data || null, error: '' },
    }));
    try {
      const data = await getBookingDamageReport(bookingId);
      setDamageMap((prev) => ({
        ...prev,
        [bookingId]: { open: true, loading: false, data, error: '' },
      }));
    } catch (err) {
      setDamageMap((prev) => ({
        ...prev,
        [bookingId]: {
          open: true,
          loading: false,
          data: null,
          error: err?.response?.data?.message || 'Unable to load QC & damage report',
        },
      }));
    }
  };

  const toggleTripGps = async (bookingId) => {
    const current = telemetryMap[bookingId];
    if (current?.open) {
      setTelemetryMap((prev) => ({ ...prev, [bookingId]: { ...current, open: false } }));
      return;
    }
    setTelemetryMap((prev) => ({
      ...prev,
      [bookingId]: { open: true, loading: true, data: current?.data || null, error: '' },
    }));
    try {
      const data = await getBookingTelemetry(bookingId);
      setTelemetryMap((prev) => ({
        ...prev,
        [bookingId]: { open: true, loading: false, data, error: '' },
      }));
    } catch (err) {
      setTelemetryMap((prev) => ({
        ...prev,
        [bookingId]: {
          open: true,
          loading: false,
          data: null,
          error: err?.response?.data?.message || 'Unable to load trip hub & GPS details',
        },
      }));
    }
  };

  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;
    getMyBookings()
      .then((data) => {
        if (!active) return;
        setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
        setErrorMsg('');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err.message || 'Failed to load your bookings.');
      })
      .finally(() => {
        if (active) setLoadedTick(reloadTick);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const loading = loadedTick !== reloadTick;

  const filteredBookings = useMemo(() => {
    if (statusFilter === 'All') return bookings;
    return bookings.filter((b) => b.status === statusFilter);
  }, [bookings, statusFilter]);

  const openCancelPanel = (booking) => {
    setExtendingId(null);
    setActionError('');
    setCancellingId(booking._id);
    setCancelReason('');
  };

  const handleConfirmCancel = async (bookingId) => {
    setCancelSubmitting(true);
    setActionError('');
    try {
      const res = await cancelBooking(bookingId, cancelReason.trim());
      if (res?.booking) {
        setBookings((prev) =>
          prev.map((item) => (item._id === bookingId ? res.booking : item))
        );
      }
      setCancellingId(null);
      setCancelReason('');
    } catch (err) {
      setActionError(err.message || 'Unable to cancel booking.');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const fetchExtensionQuote = async (bookingId, nextDate) => {
    setExtendQuoteState({ loading: true, quote: null, available: true, error: '' });
    try {
      const res = await getBookingExtensionQuote(bookingId, nextDate);
      setExtendQuoteState({
        loading: false,
        quote: res?.quote || null,
        available: res?.available !== false,
        error: res?.available === false ? (res?.unavailableReason || 'Dates conflict with another reservation.') : '',
      });
    } catch (err) {
      setExtendQuoteState({
        loading: false,
        quote: null,
        available: false,
        error: err.message || 'Could not compute extension quote.',
      });
    }
  };

  const openExtendPanel = (booking) => {
    setCancellingId(null);
    setActionError('');
    const minNext = addDaysToUtcDateInput(toUtcDateInputValue(booking.returnDate), 1);
    setExtendingId(booking._id);
    setExtendDate(minNext);
    fetchExtensionQuote(booking._id, minNext);
  };

  const handleExtendDateChange = (bookingId, nextDate) => {
    setExtendDate(nextDate);
    if (nextDate) {
      fetchExtensionQuote(bookingId, nextDate);
    }
  };

  const handleConfirmExtend = async (bookingId) => {
    if (!extendDate) return;
    setExtendSubmitting(true);
    setActionError('');
    try {
      const res = await extendBooking(bookingId, { newReturnDate: extendDate });
      if (res?.booking) {
        setBookings((prev) =>
          prev.map((item) => (item._id === bookingId ? res.booking : item))
        );
      }
      setExtendingId(null);
    } catch (err) {
      setActionError(err.message || 'Could not extend booking.');
    } finally {
      setExtendSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#111315] pt-28 sm:pt-32 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="bg-white rounded-3xl border border-[#e5e7eb] p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#b58918]">
              Reservations
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111315] mt-0.5">
              My Bookings
            </h1>
            <p className="text-xs sm:text-sm text-[#6b7280] mt-1">
              View live reservations, extend rental dates, or cancel within policy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/cars"
              className="inline-flex items-center gap-2 bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
            >
              <Car className="w-4 h-4" />
              <span>Book Another Vehicle</span>
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold px-4 py-2.5 rounded-xl transition"
            >
              <span>Dashboard</span>
            </Link>
          </div>
        </div>

        {/* Status Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#111315] text-white'
                    : 'bg-white border border-[#e5e7eb] text-[#4b5563] hover:text-[#111315]'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        {actionError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-700"
          >
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 rounded-3xl bg-white border border-[#e5e7eb] animate-pulse"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="bg-white rounded-3xl border border-red-200 p-10 text-center space-y-4">
            <AlertTriangle className="w-9 h-9 text-red-600 mx-auto" />
            <p className="text-sm font-bold text-[#111315]">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#e5e7eb] py-16 px-6 text-center space-y-4">
            <Calendar className="w-10 h-10 text-[#b58918] mx-auto" />
            <h2 className="text-xl font-extrabold text-[#111315]">
              {statusFilter === 'All' ? 'No Bookings Yet' : `No ${statusFilter} Bookings`}
            </h2>
            <p className="text-xs sm:text-sm text-[#6b7280] max-w-md mx-auto">
              {statusFilter === 'All'
                ? 'When you reserve a vehicle from the AutoSphere fleet, your server-verified booking details will appear here.'
                : 'Switch filters or create a new reservation from our available fleet.'}
            </p>
            <div className="pt-2">
              <Link
                to="/cars"
                className="inline-flex items-center gap-2 bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition"
              >
                <span>Browse Fleet</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => {
              const vehicle = booking.vehicle || {};
              const canCancel = booking.status === 'Pending' || booking.status === 'Confirmed';
              const canExtend =
                booking.status === 'Pending' ||
                booking.status === 'Confirmed' ||
                booking.status === 'Active';
              const minExtendDate = addDaysToUtcDateInput(
                toUtcDateInputValue(booking.returnDate),
                1
              );

              return (
                <article
                  key={booking._id}
                  className="bg-white rounded-3xl border border-[#e5e7eb] p-5 sm:p-6 shadow-2xs space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      {vehicle.image && (
                        <img
                          src={resolveMediaUrl(vehicle.image)}
                          alt={vehicle.name || 'Vehicle'}
                          className="w-24 h-20 rounded-2xl object-cover bg-[#16181c] shrink-0 hidden sm:block"
                        />
                      )}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold font-mono text-[#b58918]">
                            #{String(booking._id).slice(-6).toUpperCase()}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              STATUS_BADGE_STYLES[booking.status] || 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {booking.status}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#f3f4f6] text-[#374151]">
                            {booking.paymentStatus}
                          </span>
                        </div>

                        <h2 className="text-lg font-extrabold text-[#111315]">
                          {vehicle.name || 'Vehicle'}
                        </h2>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6b7280]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-[#b58918]" />
                            {formatUTCDate(booking.pickupDate)} → {formatUTCDate(booking.returnDate)} ({booking.totalDays}{' '}
                            {booking.totalDays === 1 ? 'Day' : 'Days'})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#b58918]" />
                            {booking.pickupLocation} → {booking.dropoffLocation}
                          </span>
                        </div>

                        {booking.status === 'Pending' && booking.holdExpiresAt && (
                          <p className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Hold expires: {formatLocalDateTime(booking.holdExpiresAt)}</span>
                          </p>
                        )}

                        {booking.status === 'Cancelled' && booking.cancellation?.reason && (
                          <p className="text-[11px] text-red-700 font-medium">
                            Cancelled: {booking.cancellation.reason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:items-end justify-between gap-3 shrink-0">
                      <div className="sm:text-right">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9ca3af]">
                          Rental Total
                        </p>
                        <p className="text-xl font-extrabold text-[#111315] tabular-nums">
                          {formatINR(booking.totalPrice)}
                        </p>
                        {booking.priceBreakdown?.securityDeposit > 0 && (
                          <p className="text-[11px] text-[#6b7280] tabular-nums">
                            + {formatINR(booking.priceBreakdown.securityDeposit)} refundable deposit
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {booking.status === 'Pending' && booking.paymentStatus === 'Unpaid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingId(null);
                              setExtendingId(null);
                              setPayingBalanceId(null);
                              setPayingId((prev) => (prev === booking._id ? null : booking._id));
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-bold transition cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>
                              {payingId === booking._id
                                ? 'Hide Checkout'
                                : booking.paymentPlan === 'deposit_first'
                                  ? `Pay Deposit (${formatINR(booking.priceBreakdown?.upfrontPayableInr ?? booking.priceBreakdown?.securityDeposit ?? 0)})`
                                  : 'Pay Now'}
                            </span>
                          </button>
                        )}

                        {booking.status === 'Confirmed' &&
                          booking.balancePaymentStatus === 'DueAtPickup' &&
                          (booking.priceBreakdown?.remainingRentalBalanceInr || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingId(null);
                                setExtendingId(null);
                                setPayingId(null);
                                setPayingBalanceId((prev) => (prev === booking._id ? null : booking._id));
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>
                                {payingBalanceId === booking._id
                                  ? 'Hide Balance Checkout'
                                  : `Pay Pickup Balance (${formatINR(booking.priceBreakdown.remainingRentalBalanceInr)})`}
                              </span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await api.get(`/bookings/${booking._id}/agreement?format=html`, {
                                responseType: 'text',
                              });
                              const blob = new Blob([res.data], { type: 'text/html;charset=utf-8' });
                              const url = URL.createObjectURL(blob);
                              const win = window.open(url, '_blank', 'noopener,noreferrer');
                              if (!win) {
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `autosphere-agreement-${booking._id.slice(-8)}.html`;
                                a.click();
                              }
                              setTimeout(() => URL.revokeObjectURL(url), 60000);
                            } catch (err) {
                              setErrorMsg(err.message || 'Could not load rental agreement.');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#4b5563]" />
                          <span>Agreement</span>
                        </button>

                        {(booking.paymentStatus === 'Paid' || booking.paymentStatus === 'Refunded') && (
                          <Link
                            to={`/invoices/${booking._id}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold transition"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#b58918]" />
                            <span>Invoice</span>
                          </Link>
                        )}

                        {(booking.status === 'Confirmed' || booking.status === 'Active') && (
                          <button
                            type="button"
                            onClick={() => toggleTripGps(booking._id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold transition cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5 text-[#b58918]" />
                            <span>{telemetryMap[booking._id]?.open ? 'Hide GPS & Hub' : 'Trip GPS & Hub'}</span>
                          </button>
                        )}

                        {(booking.status === 'Confirmed' || booking.status === 'Active' || booking.status === 'Completed') && (
                          <button
                            type="button"
                            onClick={() => toggleDamageView(booking._id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold transition cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#b58918]" />
                            <span>{damageMap[booking._id]?.open ? 'Hide QC Report' : 'QC & Damage'}</span>
                          </button>
                        )}

                        {canExtend && (
                          <button
                            type="button"
                            onClick={() => openExtendPanel(booking)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold transition cursor-pointer"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>Extend</span>
                          </button>
                        )}

                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => openCancelPanel(booking)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-600 hover:text-white text-red-700 text-xs font-bold transition cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {damageMap[booking._id]?.open && (
                    <div className="border-t border-[#f3f4f6] bg-[#fafafa] px-5 sm:px-6 py-4 text-xs space-y-3">
                      {damageMap[booking._id].loading ? (
                        <p className="text-[#6b7280] font-semibold">Loading QC baseline &amp; damage report...</p>
                      ) : damageMap[booking._id].error ? (
                        <p className="text-red-700 font-semibold">{damageMap[booking._id].error}</p>
                      ) : (
                        (() => {
                          const dmg = damageMap[booking._id].data;
                          const baseline = dmg?.vehicleBaselinePhotos || [];
                          const items = dmg?.damageItems || [];
                          return (
                            <div className="space-y-3">
                              <div>
                                <p className="font-extrabold text-[#111315] mb-1.5">
                                  Vehicle QC Baseline Photos ({baseline.length})
                                </p>
                                {baseline.length === 0 ? (
                                  <p className="text-[#6b7280]">No baseline walk-around photos recorded for this vehicle.</p>
                                ) : (
                                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                                    {baseline.map((p) => (
                                      <a
                                        key={p.label}
                                        href={resolveMediaUrl(p.url)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="rounded-lg overflow-hidden border border-gray-200 bg-white block"
                                      >
                                        <img
                                          src={resolveMediaUrl(p.url)}
                                          alt={p.label}
                                          className="w-full h-14 object-cover"
                                        />
                                        <p className="text-[10px] font-bold text-center text-[#111315] py-0.5 truncate px-1">
                                          {p.label}
                                        </p>
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {items.length > 0 && (
                                <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 space-y-1.5">
                                  <p className="font-extrabold text-red-800">
                                    Return QC Damage Charges ({formatINR(dmg.report?.totalDamageCostInr || 0)})
                                  </p>
                                  {items.map((d, idx) => (
                                    <div key={`${d.label}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-red-100 px-3 py-2">
                                      <span>
                                        <strong>{d.label}:</strong> {d.reason}
                                      </span>
                                      <span className="flex items-center gap-2">
                                        <strong className="text-red-700">{formatINR(d.repairCostInr)}</strong>
                                        {d.afterUrl && (
                                          <a
                                            href={resolveMediaUrl(d.afterUrl)}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-[#b58918] font-bold hover:underline"
                                          >
                                            View Photo
                                          </a>
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {telemetryMap[booking._id]?.open && (
                    <div className="border-t border-[#f3f4f6] bg-[#fafafa] px-5 sm:px-6 py-4 text-xs space-y-2">
                      {telemetryMap[booking._id].loading ? (
                        <p className="text-[#6b7280] font-semibold">Loading hub & vehicle GPS status...</p>
                      ) : telemetryMap[booking._id].error ? (
                        <p className="text-red-700 font-semibold">{telemetryMap[booking._id].error}</p>
                      ) : (
                        (() => {
                          const info = telemetryMap[booking._id].data;
                          return (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-1">
                                <p className="font-extrabold text-[#111315]">Pickup & Dropoff Hub GPS</p>
                                <p className="text-[#4b5563]">
                                  Pickup: <span className="font-semibold text-[#111315]">{info?.pickupHub?.name}</span>
                                  {info?.pickupHub?.lat && (
                                    <>
                                      {' '}
                                      ·{' '}
                                      <a
                                        href={`https://www.openstreetmap.org/?mlat=${info.pickupHub.lat}&mlon=${info.pickupHub.lng}#map=15/${info.pickupHub.lat}/${info.pickupHub.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-[#b58918] font-bold hover:underline"
                                      >
                                        Open Map
                                      </a>
                                    </>
                                  )}
                                </p>
                                <p className="text-[#4b5563]">
                                  Dropoff: <span className="font-semibold text-[#111315]">{info?.dropoffHub?.name}</span>
                                  {info?.dropoffHub?.lat && (
                                    <>
                                      {' '}
                                      ·{' '}
                                      <a
                                        href={`https://www.openstreetmap.org/?mlat=${info.dropoffHub.lat}&mlon=${info.dropoffHub.lng}#map=15/${info.dropoffHub.lat}/${info.dropoffHub.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-[#b58918] font-bold hover:underline"
                                      >
                                        Open Map
                                      </a>
                                    </>
                                  )}
                                </p>
                              </div>
                              <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-1">
                                <p className="font-extrabold text-[#111315]">Active Vehicle Telemetry</p>
                                {info?.liveTelemetryAvailable && info?.telemetry ? (
                                  <>
                                    <p className="text-[#4b5563]">
                                      Odometer: <span className="font-bold text-[#111315]">{info.telemetry.odometerKm} km</span> · Fuel/SOC:{' '}
                                      <span className="font-bold text-[#111315]">{info.telemetry.fuelOrBatteryPercent}%</span>
                                    </p>
                                    <p className="text-[#4b5563]">
                                      Coords: {info.telemetry.lat.toFixed(4)}, {info.telemetry.lng.toFixed(4)} ·{' '}
                                      <a
                                        href={`https://www.openstreetmap.org/?mlat=${info.telemetry.lat}&mlon=${info.telemetry.lng}#map=15/${info.telemetry.lat}/${info.telemetry.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-[#b58918] font-bold hover:underline"
                                      >
                                        View Vehicle Pin
                                      </a>
                                    </p>
                                  </>
                                ) : (
                                  <p className="text-[#6b7280]">
                                    {booking.status === 'Active'
                                      ? 'No live OBD/GPS tracker ping recorded for this vehicle yet.'
                                      : 'Live vehicle telemetry is only shown while your trip is Active.'}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {/* Inline Razorpay Checkout */}
                  {payingId === booking._id && booking.paymentStatus === 'Unpaid' && (
                    <div className="border-t border-[#e5e7eb] pt-4">
                      <PaymentStep
                        booking={booking}
                        onPaymentSuccess={(verified) => {
                          if (verified?.booking) {
                            setBookings((prev) =>
                              prev.map((item) =>
                                item._id === booking._id ? verified.booking : item
                              )
                            );
                          }
                          setPayingId(null);
                        }}
                      />
                    </div>
                  )}

                  {payingBalanceId === booking._id &&
                    booking.balancePaymentStatus === 'DueAtPickup' && (
                      <div className="border-t border-[#e5e7eb] pt-4">
                        <PaymentStep
                          booking={booking}
                          purpose="pickup_balance"
                          onPaymentSuccess={(verified) => {
                            if (verified?.booking) {
                              setBookings((prev) =>
                                prev.map((item) =>
                                  item._id === booking._id ? verified.booking : item
                                )
                              );
                            }
                            setPayingBalanceId(null);
                          }}
                        />
                      </div>
                    )}

                  {/* Inline Cancel Confirmation */}
                  {cancellingId === booking._id && (
                    <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                      <p className="text-xs font-bold text-[#111315]">
                        Confirm cancellation for #{String(booking._id).slice(-6).toUpperCase()}
                      </p>
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Optional cancellation reason..."
                        className="w-full rounded-xl border border-[#e5e7eb] px-3.5 py-2 text-xs text-[#111315] focus:border-[#b58918] focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={cancelSubmitting}
                          onClick={() => handleConfirmCancel(booking._id)}
                          className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                        >
                          {cancelSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancellingId(null)}
                          className="px-4 py-2 rounded-xl border border-[#e5e7eb] text-xs font-bold text-[#4b5563] hover:text-[#111315] transition cursor-pointer"
                        >
                          Keep Booking
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Extend Form */}
                  {extendingId === booking._id && (
                    <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="space-y-1">
                          <label
                            htmlFor={`extend-date-${booking._id}`}
                            className="block text-xs font-bold text-[#111315]"
                          >
                            New Return Date (UTC)
                          </label>
                          <input
                            id={`extend-date-${booking._id}`}
                            type="date"
                            min={minExtendDate}
                            value={extendDate}
                            onChange={(e) => handleExtendDateChange(booking._id, e.target.value)}
                            className="rounded-xl border border-[#e5e7eb] px-3.5 py-2 text-xs font-semibold text-[#111315] focus:border-[#b58918] focus:outline-none"
                          />
                        </div>

                        <div className="text-xs">
                          {extendQuoteState.loading ? (
                            <span className="text-[#6b7280]">Checking availability &amp; quote...</span>
                          ) : extendQuoteState.error ? (
                            <span className="font-bold text-red-700">{extendQuoteState.error}</span>
                          ) : extendQuoteState.quote ? (
                            <span className="font-bold text-[#111315]">
                              Updated Total: {formatINR(extendQuoteState.quote.rentalTotal)} ({extendQuoteState.quote.days} days)
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            extendSubmitting ||
                            extendQuoteState.loading ||
                            !extendQuoteState.available ||
                            Boolean(extendQuoteState.error)
                          }
                          onClick={() => handleConfirmExtend(booking._id)}
                          className="px-4 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                        >
                          {extendSubmitting ? 'Updating...' : 'Confirm Extension'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExtendingId(null)}
                          className="px-4 py-2 rounded-xl border border-[#e5e7eb] text-xs font-bold text-[#4b5563] hover:text-[#111315] transition cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
