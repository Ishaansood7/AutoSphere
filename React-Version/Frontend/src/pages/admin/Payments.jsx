import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { getAdminPayments, reconcileAdminPayment, refundAdminPayment } from '../../services/adminServices';
import { formatINR, formatLocalDateTime } from '../../utils/formatters';

const PAYMENT_STATUS_STYLE = {
  Created: 'bg-gray-100 text-gray-700 border-gray-200',
  Authorized: 'bg-blue-50 text-blue-700 border-blue-200',
  Captured: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PartiallyRefunded: 'bg-amber-50 text-amber-800 border-amber-200',
  Refunded: 'bg-purple-50 text-purple-700 border-purple-200',
  Failed: 'bg-red-50 text-red-700 border-red-200',
};

export default function Payments() {
  const [payments, setPayments] = useState([]);
  const [reconciliation, setReconciliation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState('All');
  const [modeFilter, setModeFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('Admin initiated refund');
  const [refunding, setRefunding] = useState(false);

  const fetchPaymentsPayload = useCallback(async () => {
    const params = { limit: 50 };
    if (statusFilter !== 'All') params.status = statusFilter;
    if (modeFilter !== 'All') params.mode = modeFilter;
    if (searchQuery.trim()) params.q = searchQuery.trim();
    return getAdminPayments(params);
  }, [statusFilter, modeFilter, searchQuery]);

  const loadPayments = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchPaymentsPayload();
      setPayments(data.payments || []);
      setReconciliation(data.reconciliation || null);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load payment transactions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchPaymentsPayload();
        if (active) {
          setPayments(data.payments || []);
          setReconciliation(data.reconciliation || null);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err?.response?.data?.message || 'Failed to load payment transactions');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchPaymentsPayload]);

  const openRefundModal = (payment) => {
    const remaining = Math.max(0, (payment.amount || 0) - (payment.refundedAmount || 0));
    setRefundTarget(payment);
    setRefundAmount(String(remaining));
    setRefundReason('Admin initiated refund');
  };

  const handleConfirmRefund = async (event) => {
    event.preventDefault();
    if (!refundTarget) return;
    const numericAmount = Number(refundAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Refund amount must be positive.');
      return;
    }

    setRefunding(true);
    setError('');
    try {
      const idempotencyKey = `adm-ref-${refundTarget._id}-${Date.now()}`;
      await refundAdminPayment(
        refundTarget._id,
        { amount: numericAmount, reason: refundReason.trim() || 'Admin initiated refund' },
        idempotencyKey
      );
      setNotice(`Refund of ${formatINR(numericAmount)} processed for ${refundTarget.orderId}.`);
      setRefundTarget(null);
      await loadPayments();
    } catch (err) {
      setError(err?.response?.data?.message || 'Refund failed');
    } finally {
      setRefunding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-[#111315]">Payments & Razorpay Reconciliation</h2>
        <p className="text-sm text-gray-600">
          Inspect captured transactions, verify ledger consistency, and issue idempotent Razorpay refunds.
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

      {/* Reconciliation Summary */}
      {reconciliation && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Gross Captured</p>
            <p className="text-2xl font-extrabold text-[#111315] mt-1">
              {formatINR(reconciliation.capturedTotalInr || 0)}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {reconciliation.capturedCount} captured · {reconciliation.pendingCount} pending
            </p>
          </div>
          <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Total Refunded</p>
            <p className="text-2xl font-extrabold text-purple-700 mt-1">
              {formatINR(reconciliation.refundedTotalInr || 0)}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {reconciliation.refundedCount} full · {reconciliation.partiallyRefundedCount} partial
            </p>
          </div>
          <div className="bg-white rounded-3xl border border-[#e5e7eb] p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Net Collected</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">
              {formatINR(reconciliation.netCapturedInr || 0)}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {reconciliation.failedCount} failed attempts
            </p>
          </div>
          <div
            className={`rounded-3xl border p-5 ${
              reconciliation.mismatchedBookingsCount === 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-amber-50 border-amber-200'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-gray-700">
              Reconciliation Health
            </p>
            <p className="text-lg font-extrabold text-[#111315] mt-1">
              {reconciliation.mismatchedBookingsCount === 0
                ? 'Balanced Ledger'
                : `${reconciliation.mismatchedBookingsCount} Mismatch(es)`}
            </p>
            <p className="text-xs text-gray-700 mt-1">
              {reconciliation.mismatchedBookingsCount === 0
                ? 'Every captured payment matches a paid booking.'
                : 'Captured payments exist with unpaid/pending bookings.'}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#e5e7eb] p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order ID, payment ID, customer..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 text-sm"
          />
        </div>
        <select
          aria-label="Filter payment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          {['All', 'Created', 'Authorized', 'Captured', 'PartiallyRefunded', 'Refunded', 'Failed'].map(
            (s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Payment States' : s}
              </option>
            )
          )}
        </select>
        <select
          aria-label="Filter gateway mode"
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold"
        >
          <option value="All">All Modes</option>
          <option value="test">Test Mode</option>
          <option value="live">Live Mode</option>
        </select>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-3xl border border-[#e5e7eb] overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading payment ledger...</div>
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">No payments match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-[#e5e7eb] text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Razorpay IDs</th>
                  <th className="py-3.5 px-4">Customer & Vehicle</th>
                  <th className="py-3.5 px-4">Amount / Refunded</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Created</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {payments.map((p) => {
                  const refundable =
                    (p.status === 'Captured' || p.status === 'PartiallyRefunded') &&
                    (p.amount || 0) > (p.refundedAmount || 0);

                  return (
                    <tr key={p._id} className="hover:bg-gray-50/70">
                      <td className="py-3.5 px-4 font-mono text-xs">
                        <p className="font-bold text-[#111315]">{p.orderId}</p>
                        <p className="text-gray-500">{p.paymentId || 'No payment_id'}</p>
                        <span className="inline-block mt-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                          {p.mode || 'test'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-[#111315]">{p.user?.name || 'Customer'}</p>
                        <p className="text-xs text-gray-500">
                          {p.booking?.vehicle?.name || 'Booking'} ·{' '}
                          {p.booking?.status || '—'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        <p className="font-extrabold text-[#111315]">{formatINR(p.amount)}</p>
                        {p.refundedAmount > 0 && (
                          <p className="text-xs font-semibold text-purple-700">
                            Refunded {formatINR(p.refundedAmount)}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            PAYMENT_STATUS_STYLE[p.status] || PAYMENT_STATUS_STYLE.Created
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-gray-500 tabular-nums">
                        {formatLocalDateTime(p.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        {p.invoice?._id && (
                          <Link
                            to={`/invoices/${p.invoice._id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-[#111315]"
                          >
                            <span>Invoice</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        )}
                        {(p.status === 'Created' || p.status === 'Authorized') && (
                          <button
                            type="button"
                            onClick={async () => {
                              setError('');
                              setNotice('');
                              try {
                                const res = await reconcileAdminPayment(p._id);
                                setNotice(res?.reconciled ? `Reconciled order ${p.orderId}.` : res?.message || 'No captured payment found yet.');
                                await loadPayments();
                              } catch (err) {
                                setError(err?.response?.data?.message || 'Reconciliation failed');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-xs font-bold text-blue-700 cursor-pointer"
                          >
                            <span>Reconcile</span>
                          </button>
                        )}
                        {refundable && (
                          <button
                            type="button"
                            onClick={() => openRefundModal(p)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Refund</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Refund Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-lg font-extrabold text-[#111315]">Process Razorpay Refund</h3>
              <button type="button" onClick={() => setRefundTarget(null)}>
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <p className="text-xs text-gray-600">
              Order <span className="font-mono font-bold">{refundTarget.orderId}</span> · Remaining
              refundable balance:{' '}
              <span className="font-bold text-[#111315]">
                {formatINR((refundTarget.amount || 0) - (refundTarget.refundedAmount || 0))}
              </span>
            </p>
            <form onSubmit={handleConfirmRefund} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Refund Amount (INR)
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  max={(refundTarget.amount || 0) - (refundTarget.refundedAmount || 0)}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Refund Reason
                </label>
                <input
                  required
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refunding}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                >
                  {refunding ? 'Processing Refund...' : 'Issue Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
