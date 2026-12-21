import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Download, Printer, RefreshCw } from 'lucide-react';
import { downloadInvoiceHtml, getPaymentInvoice } from '../services/paymentServices';
import { formatINR, formatUTCDate, resolveMediaUrl } from '../utils/formatters';

export default function Invoice() {
  const { id } = useParams();
  const [state, setState] = useState({ loadedId: '', invoice: null, error: '' });
  const [reloadTick, setReloadTick] = useState(0);
  const [downloading, setDownloading] = useState(false);

  const requestKey = `${id}|${reloadTick}`;

  useEffect(() => {
    let active = true;
    getPaymentInvoice(id)
      .then((res) => {
        if (!active) return;
        setState({ loadedId: requestKey, invoice: res?.invoice || null, error: '' });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loadedId: requestKey,
          invoice: null,
          error: err.message || 'Unable to load invoice.',
        });
      });
    return () => {
      active = false;
    };
  }, [id, requestKey]);

  const loading = state.loadedId !== requestKey;
  const { invoice, error } = state;

  const handleDownload = async () => {
    if (!invoice) return;
    setDownloading(true);
    try {
      await downloadInvoiceHtml(invoice._id, invoice.invoiceNumber);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f4f5f7] text-[#111315] pt-28 pb-20 px-4 sm:px-6 print:bg-white print:pt-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            to="/my-bookings"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#111315] hover:text-[#b58918] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to My Bookings</span>
          </Link>

          {invoice && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#e5e7eb] bg-white hover:bg-[#f9fafb] text-xs font-bold text-[#111315] transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? 'Downloading...' : 'Download HTML'}</span>
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="h-96 rounded-3xl bg-white border border-[#e5e7eb] animate-pulse" />
        ) : error ? (
          <div className="bg-white rounded-3xl border border-red-200 p-10 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="text-xl font-extrabold text-[#111315]">Invoice Unavailable</h1>
            <p className="text-sm text-[#6b7280]">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : invoice ? (
          <section className="bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-7 sm:p-10 space-y-8 print:border-0 print:shadow-none">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#e5e7eb] pb-6">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#b58918]">
                  Tax Invoice / Receipt
                </p>
                <h1 className="text-2xl font-extrabold font-mono text-[#111315] mt-1">
                  {invoice.invoiceNumber}
                </h1>
                <p className="text-xs text-[#6b7280] mt-1">
                  Issued: {formatUTCDate(invoice.issuedAt)} · Status:{' '}
                  <span className="font-bold text-[#111315]">{invoice.status}</span>
                </p>
              </div>
              <div className="sm:text-right text-xs text-[#4b5563] space-y-0.5">
                <p className="font-extrabold text-[#111315]">{invoice.seller?.legalName}</p>
                <p>{invoice.seller?.address}</p>
                <p className="font-mono">
                  GSTIN: {invoice.seller?.gstin} · SAC: {invoice.seller?.sacCode}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9ca3af]">
                  Billed To
                </p>
                <p className="text-sm font-bold text-[#111315]">{invoice.customer?.name}</p>
                <p className="text-[#6b7280]">{invoice.customer?.email}</p>
                {invoice.customer?.phone && (
                  <p className="text-[#6b7280]">{invoice.customer.phone}</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9ca3af]">
                  Rental Details
                </p>
                <p className="text-sm font-bold text-[#111315]">
                  {invoice.vehicleSummary?.name}
                </p>
                <p className="text-[#6b7280]">
                  {invoice.vehicleSummary?.pickupLocation} → {invoice.vehicleSummary?.dropoffLocation}
                </p>
                <p className="text-[#6b7280]">
                  {formatUTCDate(invoice.vehicleSummary?.pickupDate)} to{' '}
                  {formatUTCDate(invoice.vehicleSummary?.returnDate)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5e7eb] text-[10px] font-extrabold uppercase tracking-wider text-[#9ca3af]">
                    <th className="py-2.5 pr-4">Description</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 pl-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f4f6] tabular-nums">
                  {(invoice.lineItems || []).map((item, idx) => (
                    <tr key={`${item.description}-${idx}`}>
                      <td className="py-3 pr-4 font-semibold text-[#111315]">{item.description}</td>
                      <td className="py-3 px-3 text-right text-[#6b7280]">{item.quantity}</td>
                      <td className="py-3 px-3 text-right text-[#6b7280]">
                        {formatINR(item.unitAmount)}
                      </td>
                      <td className="py-3 pl-3 text-right font-bold text-[#111315]">
                        {formatINR(item.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-[#e5e7eb] pt-5 space-y-2 text-xs sm:text-sm text-right tabular-nums">
              <div className="flex justify-end gap-8 text-[#6b7280]">
                <span>Taxable Value</span>
                <span className="font-semibold text-[#111315]">
                  {formatINR(invoice.taxableAmount)}
                </span>
              </div>
              <div className="flex justify-end gap-8 text-[#6b7280]">
                <span>Tax ({invoice.taxRatePercent}%)</span>
                <span className="font-semibold text-[#111315]">{formatINR(invoice.taxAmount)}</span>
              </div>
              <div className="flex justify-end gap-8 text-base sm:text-lg font-extrabold text-[#111315] pt-2 border-t border-[#f3f4f6]">
                <span>Total Paid (INR)</span>
                <span className="text-[#b58918]">{formatINR(invoice.totalAmount)}</span>
              </div>
              {invoice.securityDeposit > 0 && (
                <p className="text-[11px] text-[#6b7280]">
                  Refundable Security Deposit (collected separately at pickup):{' '}
                  {formatINR(invoice.securityDeposit)}
                </p>
              )}
            </div>

            {Array.isArray(invoice.damageItems) && invoice.damageItems.length > 0 && (
              <div className="rounded-2xl border border-red-200 bg-red-50/50 p-4 space-y-2 text-xs">
                <p className="font-extrabold text-red-800 uppercase tracking-wider text-[11px]">
                  Post-Trip QC &amp; Damage Deductions
                </p>
                <div className="space-y-2">
                  {invoice.damageItems.map((d, idx) => (
                    <div
                      key={`${d.label}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-red-100 p-3"
                    >
                      <div>
                        <p className="font-bold text-[#111315]">{d.label}</p>
                        <p className="text-[#4b5563]">{d.reason}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-extrabold text-red-700">{formatINR(d.repairCostInr)}</span>
                        {d.afterUrl && (
                          <a
                            href={resolveMediaUrl(d.afterUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-bold text-[#b58918] hover:underline"
                          >
                            View Photo
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
