import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { createPaymentOrder, reconcilePayment, verifyPayment } from '../services/paymentServices';
import { loadRazorpayScript } from '../utils/razorpay';
import { formatINR, formatLocalDateTime } from '../utils/formatters';

function formatCountdown(remainingMs) {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function buildOrderIdempotencyKey(bookingId) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ord_${bookingId}_${crypto.randomUUID()}`;
  }
  return `ord_${bookingId}_${Date.now()}`;
}

export default function PaymentStep({ booking, purpose = 'booking', onPaymentSuccess }) {
  const isSettlementDue = purpose === 'settlement_due';
  const isPickupBalance = purpose === 'pickup_balance';
  const [status, setStatus] = useState(
    (isSettlementDue
      ? booking?.settlement?.settlementPaymentStatus === 'Paid'
      : isPickupBalance
        ? booking?.balancePaymentStatus && booking.balancePaymentStatus !== 'DueAtPickup'
        : booking?.paymentStatus === 'Paid' || booking?.paymentStatus === 'PartiallyPaid')
      ? 'paid'
      : 'ready'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [invoiceId, setInvoiceId] = useState(null);
  const [paymentRecordId, setPaymentRecordId] = useState(null);
  const [reconciling, setReconciling] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [orderKey] = useState(() => buildOrderIdempotencyKey(booking?._id || 'x'));

  useEffect(() => {
    if (!booking?.holdExpiresAt || booking?.paymentStatus === 'Paid' || status === 'paid') {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [booking?.holdExpiresAt, booking?.paymentStatus, status]);

  if (!booking) return null;

  const isAlreadyPaid =
    status === 'paid' ||
    (isSettlementDue
      ? booking?.settlement?.settlementPaymentStatus === 'Paid'
      : isPickupBalance
        ? booking?.balancePaymentStatus && booking.balancePaymentStatus !== 'DueAtPickup'
        : booking.paymentStatus === 'Paid' || booking.paymentStatus === 'PartiallyPaid');
  const holdRemainingMs = !isSettlementDue && !isPickupBalance && booking.holdExpiresAt
    ? new Date(booking.holdExpiresAt).getTime() - nowMs
    : null;
  const isHoldExpired = holdRemainingMs !== null && holdRemainingMs <= 0 && !isAlreadyPaid;
  const isBusy = status === 'creating_order' || status === 'opening_checkout' || status === 'verifying' || reconciling;
  const depositAmount = booking.priceBreakdown?.securityDeposit ?? 0;
  const payableAmount = isSettlementDue
    ? Number(booking?.settlement?.totalPendingCharges || 0)
    : isPickupBalance
      ? Number(booking?.priceBreakdown?.remainingRentalBalanceInr || 0)
      : Number(
          booking.priceBreakdown?.upfrontPayableInr ??
            booking.priceBreakdown?.grandTotalWithDeposit ??
            Number(booking.totalPrice || 0) + Number(depositAmount || 0)
        );

  const handleStartCheckout = async () => {
    if (isHoldExpired) {
      setErrorMsg('Your 15-minute reservation hold has expired. Please create a fresh reservation.');
      return;
    }
    setErrorMsg('');
    setStatus('creating_order');

    try {
      const orderData = await createPaymentOrder(booking._id, orderKey, purpose);
      const createdPayId = orderData?.payment?.id || orderData?.payment?._id || null;
      if (createdPayId) {
        setPaymentRecordId(createdPayId);
      }

      setStatus('opening_checkout');
      const loaded = await loadRazorpayScript();
      if (!loaded || typeof window.Razorpay !== 'function') {
        setStatus('error');
        setErrorMsg(
          'Unable to load Razorpay Checkout script. Please check your internet connection and retry.'
        );
        return;
      }

      const options = {
        key: orderData.keyId,
        amount: orderData.order.amountPaise,
        currency: orderData.order.currency || 'INR',
        name: 'AutoSphere',
        description: `Reservation #${String(booking._id).slice(-6).toUpperCase()}`,
        order_id: orderData.order.id,
        prefill: {
          name: orderData.prefill?.name || '',
          email: orderData.prefill?.email || '',
          contact: orderData.prefill?.contact || '',
        },
        theme: { color: '#b58918' },
        handler: async (gatewayResult) => {
          setStatus('verifying');
          setErrorMsg('');
          try {
            const verified = await verifyPayment({
              bookingId: booking._id,
              razorpay_order_id: gatewayResult.razorpay_order_id,
              razorpay_payment_id: gatewayResult.razorpay_payment_id,
              razorpay_signature: gatewayResult.razorpay_signature,
            });
            setStatus('paid');
            setInvoiceId(verified?.invoice?._id || booking._id);
            if (onPaymentSuccess) {
              onPaymentSuccess(verified);
            }
          } catch (verifyErr) {
            setStatus('error');
            setErrorMsg(
              verifyErr.message || 'Payment verification failed. Contact support if charged.'
            );
          }
        },
        modal: {
          ondismiss: () => {
            setStatus((current) => (current === 'paid' || current === 'verifying' ? current : 'cancelled'));
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (failure) => {
        setStatus('error');
        setErrorMsg(
          failure?.error?.description || 'Payment failed in Razorpay Checkout. You can retry safely.'
        );
      });
      rzp.open();
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message || 'Unable to start Razorpay checkout.');
    }
  };

  if (isAlreadyPaid) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
              Payment Verified &amp; Booking Confirmed
            </p>
            <p className="text-xs text-emerald-800">
              Paid {formatINR(booking.totalPrice)} via Razorpay (Test Mode). Your reservation is confirmed.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link
            to={`/invoices/${invoiceId || booking._id}`}
            className="inline-flex items-center gap-1.5 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-4 py-2 rounded-xl transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>View Tax Invoice / Receipt</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 sm:p-6 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-[#b58918]" />
          <h3 className="text-sm font-extrabold text-[#111315]">
            Complete Payment
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">
          <ShieldCheck className="w-3 h-3" />
          Razorpay Test Mode
        </span>
      </div>

      <div className="rounded-xl bg-[#f9fafb] border border-[#e5e7eb] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="space-y-1">
          <p className="font-bold text-[#111315]">
            Payable Now (Server-Verified):{' '}
            <span className="text-base font-extrabold text-[#b58918] tabular-nums">
              {formatINR(booking.totalPrice)}
            </span>
          </p>
          {depositAmount > 0 && (
            <p className="text-[#6b7280]">
              Refundable security deposit ({formatINR(depositAmount)}) is handled separately at pickup.
            </p>
          )}
          {booking.holdExpiresAt && (
            <p className={`${isHoldExpired ? 'text-red-700' : 'text-amber-800'} font-semibold flex items-center gap-1`}>
              <Clock className="w-3.5 h-3.5" />
              <span>
                {isHoldExpired
                  ? `Hold expired (${formatLocalDateTime(booking.holdExpiresAt)})`
                  : `Hold expires in ${formatCountdown(holdRemainingMs)} (${formatLocalDateTime(booking.holdExpiresAt)})`}
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {paymentRecordId && !isAlreadyPaid && (
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                setReconciling(true);
                setErrorMsg('');
                try {
                  const rec = await reconcilePayment(paymentRecordId);
                  if (rec?.reconciled || rec?.payment?.status === 'Captured') {
                    setStatus('paid');
                    setInvoiceId(rec?.invoice?._id || booking._id);
                    if (onPaymentSuccess) onPaymentSuccess(rec);
                  } else {
                    setErrorMsg(rec?.message || 'Payment not captured on Razorpay yet.');
                  }
                } catch (recErr) {
                  setErrorMsg(recErr?.response?.data?.message || recErr.message || 'Could not reconcile payment.');
                } finally {
                  setReconciling(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 border border-[#e5e7eb] hover:bg-gray-50 disabled:opacity-60 text-[#111315] text-xs font-bold px-3.5 py-3 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reconciling ? 'animate-spin' : ''}`} />
              <span>{reconciling ? 'Checking...' : 'Check Payment Status'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isBusy || isHoldExpired}
            onClick={handleStartCheckout}
            className="shrink-0 inline-flex items-center justify-center gap-2 bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider px-5 py-3 rounded-xl transition shadow-xs cursor-pointer"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {status === 'creating_order'
                    ? 'Creating Order...'
                    : status === 'verifying'
                      ? 'Verifying Signature...'
                      : reconciling
                        ? 'Reconciling...'
                        : 'Opening Razorpay...'}
                </span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {isHoldExpired
                    ? 'Hold Expired'
                    : status === 'error' || status === 'cancelled'
                      ? `Retry Payment (${formatINR(payableAmount)})`
                      : `Pay ${formatINR(payableAmount)}`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {status === 'cancelled' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Checkout was closed before payment completed. Your hold remains reserved until expiry; click Retry Payment when ready.
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p>{errorMsg}</p>
            <button
              type="button"
              onClick={handleStartCheckout}
              className="inline-flex items-center gap-1 font-bold underline hover:text-red-900 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      <p className="text-[11px] text-[#6b7280]">
        Payments are processed securely via Razorpay hosted checkout. AutoSphere never collects or stores raw card numbers.
      </p>
    </div>
  );
}
