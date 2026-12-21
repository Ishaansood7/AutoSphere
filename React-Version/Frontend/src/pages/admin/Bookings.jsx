import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Search,
  X,
} from 'lucide-react';
import {
  cancelAdminBooking,
  collectAdminPickupBalance,
  getAdminBookings,
  refundAdminDeposit,
  settleAdminBooking,
  submitAdminDamageReport,
  updateAdminBookingStatus,
  uploadFleetImage,
} from '../../services/adminServices';
import { getBookingDamageReport } from '../../services/bookingServices';
import { formatINR, formatLocalDateTime, formatUTCDate, resolveMediaUrl } from '../../utils/formatters';

const STATUS_BADGE = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Active: 'bg-blue-50 text-blue-700 border-blue-200',
  Completed: 'bg-slate-100 text-slate-700 border-slate-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

const PAYMENT_BADGE = {
  Paid: 'bg-emerald-50 text-emerald-700',
  PartiallyPaid: 'bg-blue-50 text-blue-700',
  Unpaid: 'bg-amber-50 text-amber-700',
  Refunded: 'bg-purple-50 text-purple-700',
};

export default function Bookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancelReason, setCancelReason] = useState('Cancelled by operations team');
  const [mutatingId, setMutatingId] = useState('');
  const [settlementForm, setSettlementForm] = useState({
    odometerStartKm: '',
    odometerEndKm: '',
    tollOrFineFee: '0',
    fuelFee: '0',
    lateFee: '0',
    damageFee: '0',
    notes: '',
    exteriorClean: true,
    interiorClean: true,
    tiresAndLightsOk: true,
    documentsAndKeysReturned: true,
    fastagIntact: true,
  });

  const [qcItems, setQcItems] = useState([]);
  const [otherDamages, setOtherDamages] = useState([]);
  const [uploadingQcPhoto, setUploadingQcPhoto] = useState(false);

  const openBookingModal = async (booking) => {
    setSelectedBooking(booking);
    const s = booking.settlement || {};
    const c = s.inspectionChecklist || {};
    setSettlementForm({
      odometerStartKm: s.odometerStartKm ?? '',
      odometerEndKm: s.odometerEndKm ?? '',
      tollOrFineFee: String(s.tollOrFineFee ?? 0),
      fuelFee: String(s.fuelFee ?? 0),
      lateFee: String(s.lateFee ?? 0),
      damageFee: String(s.damageFee ?? 0),
      notes: s.notes || '',
      exteriorClean: c.exteriorClean ?? Boolean(s.inspectionPassed),
      interiorClean: c.interiorClean ?? Boolean(s.inspectionPassed),
      tiresAndLightsOk: c.tiresAndLightsOk ?? Boolean(s.inspectionPassed),
      documentsAndKeysReturned: c.documentsAndKeysReturned ?? Boolean(s.inspectionPassed),
      fastagIntact: c.fastagIntact ?? Boolean(s.inspectionPassed),
    });
    setQcItems([]);
    setOtherDamages([]);
    try {
      const dmg = await getBookingDamageReport(booking._id);
      if (dmg?.report) {
        setQcItems(dmg.report.qcItems || []);
        setOtherDamages(dmg.report.otherDamages || []);
      } else {
        setQcItems(
          (dmg?.vehicleBaselinePhotos || []).map((p) => ({
            label: p.label,
            beforeUrl: p.url,
            qcStatus: 'Passed',
            afterUrl: '',
            reason: '',
            repairCostInr: 0,
          }))
        );
      }
    } catch {
      // Optional damage report preload
    }
  };

  const handleQcPhotoUpload = async (kind, index, event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingQcPhoto(true);
    setError('');
    try {
      const res = await uploadFleetImage(file);
      const url = res.asset?.fleetUrl || res.asset?.signedUrl;
      if (url) {
        if (kind === 'qc') {
          setQcItems((prev) =>
            prev.map((item, idx) => (idx === index ? { ...item, afterUrl: url } : item))
          );
        } else {
          setOtherDamages((prev) =>
            prev.map((item, idx) => (idx === index ? { ...item, photoUrl: url } : item))
          );
        }
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to upload damage photo');
    } finally {
      setUploadingQcPhoto(false);
      event.target.value = '';
    }
  };

  const handleSaveDamageReport = async () => {
    if (!selectedBooking) return;
    setMutatingId(selectedBooking._id);
    setError('');
    setNotice('');
    try {
      const res = await submitAdminDamageReport(selectedBooking._id, {
        qcItems,
        otherDamages,
        notes: settlementForm.notes,
      });
      setSettlementForm((prev) => ({
        ...prev,
        damageFee: String(res.totalDamageCostInr || 0),
      }));
      setNotice(
        `QC Damage Report saved (${formatINR(res.totalDamageCostInr || 0)}). Vehicle baseline photos updated for next customer.`
      );
      await fetchBookingsPayload();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to save QC damage report');
    } finally {
      setMutatingId('');
    }
  };

  const handleCollectPickupBalance = async () => {
    if (!selectedBooking) return;
    setMutatingId(selectedBooking._id);
    setError('');
    setNotice('');
    try {
      const res = await collectAdminPickupBalance(selectedBooking._id, { method: 'upi' });
      setSelectedBooking(res.booking);
      setNotice(
        `Collected ${formatINR(res.collectedAmountInr || 0)} pickup rental balance at hub.`
      );
      await fetchBookingsPayload();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to collect pickup balance');
    } finally {
      setMutatingId('');
    }
  };

  const handleSaveSettlement = async () => {
    if (!selectedBooking) return;
    setMutatingId(selectedBooking._id);
    setError('');
    setNotice('');
    try {
      const checklist = {
        exteriorClean: settlementForm.exteriorClean,
        interiorClean: settlementForm.interiorClean,
        tiresAndLightsOk: settlementForm.tiresAndLightsOk,
        documentsAndKeysReturned: settlementForm.documentsAndKeysReturned,
        fastagIntact: settlementForm.fastagIntact,
      };
      const res = await settleAdminBooking(selectedBooking._id, {
        ...(settlementForm.odometerStartKm !== ''
          ? { odometerStartKm: Number(settlementForm.odometerStartKm) }
          : {}),
        ...(settlementForm.odometerEndKm !== ''
          ? { odometerEndKm: Number(settlementForm.odometerEndKm) }
          : {}),
        tollOrFineFee: Number(settlementForm.tollOrFineFee) || 0,
        fuelFee: Number(settlementForm.fuelFee) || 0,
        lateFee: Number(settlementForm.lateFee) || 0,
        damageFee: Number(settlementForm.damageFee) || 0,
        inspectionChecklist: checklist,
        inspectionPassed: Object.values(checklist).every(Boolean),
        notes: settlementForm.notes,
      });
      setSelectedBooking(res.booking);
      setNotice('Return inspection & odometer settlement saved.');
      await fetchBookingsPayload();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to save settlement');
    } finally {
      setMutatingId('');
    }
  };

  const handleRefundDeposit = async (forceDeduct = false) => {
    if (!selectedBooking) return;
    setMutatingId(selectedBooking._id);
    setError('');
    setNotice('');
    try {
      const res = await refundAdminDeposit(selectedBooking._id, {
        forceDeduct,
        notes: settlementForm.notes || 'Security deposit refund processed by admin',
      });
      setSelectedBooking(res.booking);
      setNotice(
        `Security deposit processed: Refunded ${formatINR(res.settlement?.depositRefunded || 0)}, Deducted ${formatINR(res.settlement?.depositDeducted || 0)}.`
      );
      await fetchBookingsPayload();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to process security deposit refund');
    } finally {
      setMutatingId('');
    }
  };

  const fetchBookingsPayload = useCallback(async () => {
    const params = { limit: 50 };
    if (statusFilter !== 'All') params.status = statusFilter;
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = toDate;
    if (searchQuery.trim()) params.q = searchQuery.trim();
    const data = await getAdminBookings(params);
    return data.bookings || [];
  }, [statusFilter, fromDate, toDate, searchQuery]);

  const loadBookings = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchBookingsPayload();
      setBookings(list);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchBookingsPayload();
        if (active) {
          setBookings(list);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load bookings');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchBookingsPayload]);

  const handleStatusUpdate = async (booking, nextStatus) => {
    setMutatingId(booking._id);
    setError('');
    try {
      const data = await updateAdminBookingStatus(booking._id, { status: nextStatus });
      setNotice(`Booking #${String(booking._id).slice(-6).toUpperCase()} marked ${nextStatus}.`);
      setSelectedBooking((prev) =>
        prev && prev._id === booking._id ? { ...prev, ...data.booking } : prev
      );
      await loadBookings();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update booking status');
    } finally {
      setMutatingId('');
    }
  };

  const handleAdminCancel = async (booking) => {
    setMutatingId(booking._id);
    setError('');
    try {
      const data = await cancelAdminBooking(booking._id, { reason: cancelReason.trim() });
      setNotice(`Booking #${String(booking._id).slice(-6).toUpperCase()} cancelled.`);
      setSelectedBooking((prev) =>
        prev && prev._id === booking._id ? { ...prev, ...data.booking } : prev
      );
      await loadBookings();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to cancel booking');
    } finally {
      setMutatingId('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-[#111315]">Reservation Operations</h2>
        <p className="text-sm text-gray-600">
          Filter reservations by lifecycle status or date, inspect payment records, and manage handovers.
        </p>
      </div>

      {notice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between text-sm text-emerald-800 font-semibold">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-center gap-2 text-sm text-red-700 font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#e5e7eb] p-4 grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="relative lg:col-span-5">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customer, vehicle, registration, hub..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 lg:col-span-4">
          <input
            type="date"
            aria-label="Filter from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-xs"
          />
          <input
            type="date"
            aria-label="Filter to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full min-w-0 px-3 py-2 rounded-xl border border-gray-200 text-xs"
          />
        </div>
        <select
          aria-label="Filter booking status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="lg:col-span-3 w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          {['All', 'Pending', 'Confirmed', 'Active', 'Completed', 'Cancelled'].map((s) => (
            <option key={s} value={s}>
              {s === 'All' ? 'All Statuses' : s}
            </option>
          ))}
        </select>
      </div>

      {/* Bookings Table */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading reservations...</div>
        ) : bookings.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No bookings match the active filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-[#e5e7eb] text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Booking</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Vehicle & Dates (UTC)</th>
                  <th className="py-3.5 px-4">Total & Payment</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bookings.map((b) => (
                  <tr key={b._id} className="hover:bg-gray-50/70">
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#b58918]">
                      #{String(b._id).slice(-6).toUpperCase()}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-[#111315]">{b.user?.name || 'Customer'}</p>
                      <p className="text-xs text-gray-500">{b.user?.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-gray-800">{b.vehicle?.name || 'Vehicle'}</p>
                      <p className="text-xs text-gray-500 tabular-nums">
                        {formatUTCDate(b.pickupDate)} → {formatUTCDate(b.returnDate)} ({b.totalDays}d)
                      </p>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      <p className="font-extrabold text-[#111315]">{formatINR(b.totalPrice)}</p>
                      <span
                        className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          PAYMENT_BADGE[b.paymentStatus] || PAYMENT_BADGE.Unpaid
                        }`}
                      >
                        {b.paymentStatus || 'Unpaid'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full border ${
                          STATUS_BADGE[b.status] || 'bg-gray-100 text-gray-700 border-gray-200'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      {b.status === 'Confirmed' && (
                        <button
                          type="button"
                          disabled={mutatingId === b._id}
                          onClick={() => handleStatusUpdate(b, 'Active')}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          Mark Active
                        </button>
                      )}
                      {b.status === 'Active' && (
                        <button
                          type="button"
                          disabled={mutatingId === b._id}
                          onClick={() => handleStatusUpdate(b, 'Completed')}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          Mark Completed
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openBookingModal(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-[#111315] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Booking Detail & Actions Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-5 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <p className="text-xs font-mono font-bold text-[#b58918]">
                  BOOKING #{String(selectedBooking._id).slice(-6).toUpperCase()}
                </p>
                <h3 className="text-lg font-extrabold text-[#111315]">
                  {selectedBooking.vehicle?.name || 'Vehicle Reservation'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-gray-50 rounded-2xl p-4">
              <div>
                <p className="text-gray-500 font-semibold">Customer</p>
                <p className="font-bold text-[#111315]">{selectedBooking.user?.name}</p>
                <p className="text-gray-600">{selectedBooking.user?.email}</p>
                <p className="text-gray-600">{selectedBooking.user?.phone}</p>
              </div>
              <div>
                <p className="text-gray-500 font-semibold">Route & Dates</p>
                <p className="font-bold text-[#111315]">
                  {formatUTCDate(selectedBooking.pickupDate)} →{' '}
                  {formatUTCDate(selectedBooking.returnDate)}
                </p>
                <p className="text-gray-600">{selectedBooking.pickupLocation}</p>
                <p className="text-gray-600">Dropoff: {selectedBooking.dropoffLocation}</p>
              </div>
              <div>
                <p className="text-gray-500 font-semibold">Pricing</p>
                <p className="font-extrabold text-[#111315] text-sm tabular-nums">
                  {formatINR(selectedBooking.totalPrice)} ({selectedBooking.totalDays} days)
                </p>
                <p className="text-gray-600">Plan: {selectedBooking.protectionPlan || 'basic'}</p>
              </div>
              <div>
                <p className="text-gray-500 font-semibold">Payment State</p>
                <p className="font-bold text-[#111315]">
                  {selectedBooking.paymentStatus}{' '}
                  {selectedBooking.payment?.status ? `(${selectedBooking.payment.status})` : ''}
                </p>
                {selectedBooking.payment?.orderId && (
                  <p className="font-mono text-[11px] text-gray-600 truncate">
                    {selectedBooking.payment.orderId}
                  </p>
                )}
              </div>
            </div>

            {selectedBooking.cancellation?.cancelledAt && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 space-y-1">
                <p className="font-bold">
                  Cancelled ({selectedBooking.cancellation.actorRole}) on{' '}
                  {formatLocalDateTime(selectedBooking.cancellation.cancelledAt)}
                </p>
                <p>Reason: {selectedBooking.cancellation.reason}</p>
              </div>
            )}

            {/* Return Inspection, Odometer, FASTag & Security Deposit Settlement */}
            {(selectedBooking.status === 'Active' || selectedBooking.status === 'Completed') && (
              <div className="space-y-3 border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#b58918]">
                    Return Inspection, Odometer & Deposit Settlement
                  </p>
                  <span className="text-[11px] font-bold text-gray-600">
                    Deposit: {selectedBooking.depositStatus} (
                    {formatINR(selectedBooking.priceBreakdown?.securityDeposit ?? 0)})
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Start Odo (km)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.odometerStartKm}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, odometerStartKm: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">End Odo (km)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.odometerEndKm}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, odometerEndKm: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">FASTag / Tolls (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.tollOrFineFee}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, tollOrFineFee: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Fuel Shortfall (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.fuelFee}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, fuelFee: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Late Fee (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.lateFee}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, lateFee: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Damage Fee (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={settlementForm.damageFee}
                      onChange={(e) =>
                        setSettlementForm({ ...settlementForm, damageFee: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                    />
                  </div>
                </div>

                {/* QC Baseline Walk-Around & Damage Report */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#111315]">
                      QC Photo Inspection &amp; Damage Report
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setOtherDamages((prev) => [
                          ...prev,
                          { label: '', photoUrl: '', reason: '', repairCostInr: 0 },
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold hover:border-[#c59b27] cursor-pointer"
                    >
                      + Add Other Damage
                    </button>
                  </div>

                  {qcItems.length === 0 && otherDamages.length === 0 ? (
                    <p className="text-[11px] text-gray-500">
                      No QC baseline photos on this vehicle yet. Add baseline photos in Fleet Management or click &ldquo;+ Add Other Damage&rdquo; if damage occurred.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {qcItems.map((item, idx) => (
                        <div
                          key={`${item.label}-${idx}`}
                          className="rounded-lg bg-white border border-gray-200 p-2.5 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {item.beforeUrl && (
                                <img
                                  src={resolveMediaUrl(item.beforeUrl)}
                                  alt={item.label}
                                  className="w-10 h-10 rounded object-cover border border-gray-200"
                                />
                              )}
                              <span className="font-bold text-[#111315]">{item.label}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setQcItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, qcStatus: 'Passed', repairCostInr: 0 }
                                        : x
                                    )
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  item.qcStatus === 'Passed'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-gray-100 text-gray-700'
                                }`}
                              >
                                QC Passed
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQcItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx ? { ...x, qcStatus: 'Failed' } : x
                                    )
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  item.qcStatus === 'Failed'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-gray-100 text-gray-700'
                                }`}
                              >
                                QC Failed
                              </button>
                            </div>
                          </div>

                          {item.qcStatus === 'Failed' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-gray-100">
                              <label className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-dashed border-gray-300 text-[11px] font-bold cursor-pointer hover:border-[#c59b27]">
                                <span>
                                  {uploadingQcPhoto
                                    ? 'Uploading...'
                                    : item.afterUrl
                                      ? 'Photo Uploaded ✓'
                                      : 'Upload Damage Photo *'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) => handleQcPhotoUpload('qc', idx, e)}
                                  className="sr-only"
                                />
                              </label>
                              <input
                                type="text"
                                placeholder="Damage reason *"
                                value={item.reason}
                                onChange={(e) =>
                                  setQcItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx ? { ...x, reason: e.target.value } : x
                                    )
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs"
                              />
                              <input
                                type="number"
                                min="0"
                                placeholder="Repair ₹ *"
                                value={item.repairCostInr}
                                onChange={(e) =>
                                  setQcItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, repairCostInr: Number(e.target.value) || 0 }
                                        : x
                                    )
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      ))}

                      {otherDamages.map((other, idx) => (
                        <div
                          key={`other-${idx}`}
                          className="rounded-lg bg-red-50/50 border border-red-200 p-2.5 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
                        >
                          <input
                            type="text"
                            placeholder="Area (e.g. Alloy Rim) *"
                            value={other.label}
                            onChange={(e) =>
                              setOtherDamages((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                              )
                            }
                            className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                          />
                          <label className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-dashed border-gray-300 bg-white text-[11px] font-bold cursor-pointer">
                            <span>{other.photoUrl ? 'Photo ✓' : 'Upload Photo *'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(e) => handleQcPhotoUpload('other', idx, e)}
                              className="sr-only"
                            />
                          </label>
                          <input
                            type="text"
                            placeholder="Reason *"
                            value={other.reason}
                            onChange={(e) =>
                              setOtherDamages((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, reason: e.target.value } : x))
                              )
                            }
                            className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                          />
                          <input
                            type="number"
                            min="0"
                            placeholder="Repair ₹ *"
                            value={other.repairCostInr}
                            onChange={(e) =>
                              setOtherDamages((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, repairCostInr: Number(e.target.value) || 0 } : x
                                )
                              )
                            }
                            className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                          />
                        </div>
                      ))}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={mutatingId === selectedBooking._id || uploadingQcPhoto}
                          onClick={handleSaveDamageReport}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          Save QC Damage Report
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-gray-50 p-3 rounded-xl">
                  {[
                    ['exteriorClean', 'Exterior Inspected'],
                    ['interiorClean', 'Interior Clean'],
                    ['tiresAndLightsOk', 'Tires & Lights OK'],
                    ['documentsAndKeysReturned', 'Keys & RC Returned'],
                    ['fastagIntact', 'FASTag Intact'],
                  ].map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-1.5 font-semibold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settlementForm[key])}
                        onChange={(e) =>
                          setSettlementForm({ ...settlementForm, [key]: e.target.checked })
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                {selectedBooking.settlement && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs space-y-1">
                    <p className="font-bold text-[#111315]">
                      Distance: {selectedBooking.settlement.actualDistanceKm} km / Allowed{' '}
                      {selectedBooking.settlement.allowedDistanceKm} km (Extra:{' '}
                      {selectedBooking.settlement.extraKm} km →{' '}
                      {formatINR(selectedBooking.settlement.extraKmFee)})
                    </p>
                    <p className="text-gray-700">
                      Pending Due:{' '}
                      <span className="font-bold">
                        {formatINR(selectedBooking.settlement.totalPendingCharges)}
                      </span>{' '}
                      ({selectedBooking.settlement.settlementPaymentStatus}) · Deposit Refund:{' '}
                      <span className="font-bold">
                        {selectedBooking.settlement.depositRefundStatus} (
                        {formatINR(selectedBooking.settlement.depositRefunded)})
                      </span>
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={mutatingId === selectedBooking._id}
                    onClick={handleSaveSettlement}
                    className="px-4 py-2 rounded-xl bg-[#111315] hover:bg-[#c59b27] text-white text-xs font-extrabold cursor-pointer"
                  >
                    Save Settlement & Inspection
                  </button>
                  {selectedBooking.settlement &&
                    selectedBooking.settlement.depositRefundStatus !== 'Refunded' &&
                    selectedBooking.settlement.depositRefundStatus !== 'PartiallyRefunded' && (
                      <button
                        type="button"
                        disabled={mutatingId === selectedBooking._id}
                        onClick={() =>
                          handleRefundDeposit(
                            selectedBooking.settlement.settlementPaymentStatus === 'Pending'
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                      >
                        {selectedBooking.settlement.settlementPaymentStatus === 'Pending'
                          ? 'Deduct Due & Refund Deposit'
                          : 'Initiate Deposit Refund'}
                      </button>
                    )}
                </div>
              </div>
            )}

            {/* Lifecycle action buttons */}
            {(selectedBooking.status === 'Pending' ||
              selectedBooking.status === 'Confirmed' ||
              selectedBooking.status === 'Active') && (
              <div className="space-y-3 border-t border-gray-100 pt-4">
                {(selectedBooking.status === 'Pending' || selectedBooking.status === 'Confirmed') && (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Cancellation Reason (if cancelling)
                    </label>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {selectedBooking.status === 'Pending' && (
                    <button
                      type="button"
                      disabled={mutatingId === selectedBooking._id}
                      onClick={() => handleStatusUpdate(selectedBooking, 'Confirmed')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Mark Confirmed
                    </button>
                  )}
                  {selectedBooking.status === 'Confirmed' &&
                    selectedBooking.balancePaymentStatus === 'DueAtPickup' &&
                    (selectedBooking.priceBreakdown?.remainingRentalBalanceInr || 0) > 0 && (
                      <button
                        type="button"
                        disabled={mutatingId === selectedBooking._id}
                        onClick={handleCollectPickupBalance}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                      >
                        Collect Pickup Balance ({formatINR(selectedBooking.priceBreakdown.remainingRentalBalanceInr)})
                      </button>
                    )}
                  {selectedBooking.status === 'Confirmed' && (
                    <button
                      type="button"
                      disabled={mutatingId === selectedBooking._id}
                      onClick={() => handleStatusUpdate(selectedBooking, 'Active')}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Mark Active
                    </button>
                  )}
                  {selectedBooking.status === 'Active' && (
                    <button
                      type="button"
                      disabled={mutatingId === selectedBooking._id}
                      onClick={() => handleStatusUpdate(selectedBooking, 'Completed')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Mark Completed
                    </button>
                  )}
                  {(selectedBooking.status === 'Pending' ||
                    selectedBooking.status === 'Confirmed') && (
                    <button
                      type="button"
                      disabled={mutatingId === selectedBooking._id}
                      onClick={() => handleAdminCancel(selectedBooking)}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Cancel Booking
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
