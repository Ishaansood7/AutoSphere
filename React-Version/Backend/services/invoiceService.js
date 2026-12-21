const Invoice = require('../models/Invoice');
const { getNextSequence } = require('../models/Counter');

function getSellerMetadata() {
  return {
    legalName: process.env.COMPANY_LEGAL_NAME || 'AutoSphere Mobility Pvt. Ltd. (Placeholder)',
    address: process.env.COMPANY_ADDRESS || 'Ferozepur Road, Ludhiana, Punjab 141001',
    gstin: process.env.COMPANY_GSTIN || 'PENDING-CA-REGISTRATION',
    sacCode: process.env.COMPANY_SAC_CODE || '996601',
  };
}

function buildLineItems(booking) {
  const breakdown = booking.priceBreakdown || {};
  const items = [];
  const days = breakdown.days || booking.totalDays || 1;
  const dailyRate = breakdown.dailyRate ?? Math.round((booking.totalPrice || 0) / days);
  const vehicleName = booking.vehicle?.name || 'Vehicle Rental';

  items.push({
    description: `${vehicleName} (${days} ${days === 1 ? 'day' : 'days'})`,
    quantity: days,
    unitAmount: dailyRate,
    totalAmount: breakdown.baseSubtotal ?? days * dailyRate,
  });

  if (breakdown.protectionSubtotal > 0) {
    items.push({
      description: `Protection Plan (${breakdown.protectionPlan || booking.protectionPlan || 'standard'})`,
      quantity: days,
      unitAmount: breakdown.protectionDailyRate || 0,
      totalAmount: breakdown.protectionSubtotal,
    });
  }

  for (const addon of breakdown.addOns || []) {
    items.push({
      description: addon.label,
      quantity: 1,
      unitAmount: addon.amount,
      totalAmount: addon.amount,
    });
  }

  if (breakdown.serviceFee > 0) {
    items.push({
      description: 'Service & Concierge Fee',
      quantity: 1,
      unitAmount: breakdown.serviceFee,
      totalAmount: breakdown.serviceFee,
    });
  }

  return items;
}

/**
 * Issue a sequential GST-ready INR invoice for a captured booking payment (idempotent).
 */
async function issueInvoiceForPayment({ booking, payment, user }) {
  const existing = await Invoice.findOne({ booking: booking._id });
  if (existing) {
    return existing;
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const seq = await getNextSequence(`invoice_${year}`);
  const invoiceNumber = `AS-INV-${year}-${String(seq).padStart(6, '0')}`;

  const breakdown = booking.priceBreakdown || {};
  const taxAmount = breakdown.taxAmount || 0;
  const taxRatePercent = breakdown.taxRatePercent || 0;
  const totalAmount = booking.totalPrice;
  const taxableAmount = Math.max(0, totalAmount - taxAmount);

  try {
    const invoice = await Invoice.create({
      invoiceNumber,
      booking: booking._id,
      payment: payment._id,
      user: booking.user,
      issuedAt: now,
      seller: getSellerMetadata(),
      customer: {
        name: user?.name || 'AutoSphere Customer',
        email: user?.email || '',
        phone: user?.phone || '',
      },
      vehicleSummary: {
        name: booking.vehicle?.name || 'AutoSphere Vehicle',
        registrationNumber: booking.vehicle?.registrationNumber || '',
        pickupLocation: booking.pickupLocation,
        dropoffLocation: booking.dropoffLocation,
        pickupDate: booking.pickupDate,
        returnDate: booking.returnDate,
      },
      lineItems: buildLineItems(booking),
      taxRatePercent,
      taxableAmount,
      taxAmount,
      totalAmount,
      securityDeposit: breakdown.securityDeposit || 0,
      currency: 'INR',
      status: payment.status === 'Refunded'
        ? 'Refunded'
        : payment.status === 'PartiallyRefunded'
          ? 'PartiallyRefunded'
          : 'Issued',
    });
    return invoice;
  } catch (err) {
    if (err.code === 11000) {
      const raced = await Invoice.findOne({ booking: booking._id });
      if (raced) return raced;
    }
    throw err;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInrText(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
}

function renderInvoiceHtml(invoice, damageItems = []) {
  const rows = (invoice.lineItems || [])
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.description)}</td>
        <td style="text-align:right;">${escapeHtml(item.quantity)}</td>
        <td style="text-align:right;">${escapeHtml(formatInrText(item.unitAmount))}</td>
        <td style="text-align:right;">${escapeHtml(formatInrText(item.totalAmount))}</td>
      </tr>`
    )
    .join('');

  const damageSection =
    Array.isArray(damageItems) && damageItems.length > 0
      ? `<div style="margin-top:24px;padding:14px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px;">
           <h3 style="margin:0 0 8px 0;font-size:14px;color:#991b1b;">Post-Trip QC &amp; Damage Deductions</h3>
           <table>
             <thead><tr><th>Area</th><th>Reason</th><th style="text-align:right;">Repair Cost</th><th>Evidence</th></tr></thead>
             <tbody>
               ${damageItems
                 .map(
                   (d) => `<tr>
                     <td>${escapeHtml(d.label)}</td>
                     <td>${escapeHtml(d.reason)}</td>
                     <td style="text-align:right;">${escapeHtml(formatInrText(d.repairCostInr))}</td>
                     <td>${d.afterUrl ? `<a href="${escapeHtml(d.afterUrl)}" target="_blank" rel="noreferrer">View Photo</a>` : '—'}</td>
                   </tr>`
                 )
                 .join('')}
             </tbody>
           </table>
         </div>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(invoice.invoiceNumber)} — AutoSphere Receipt</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111315; margin: 40px; max-width: 780px; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .muted { color: #6b7280; font-size: 13px; }
    .grid { display: flex; justify-content: space-between; gap: 24px; margin: 24px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 10px 8px; text-align: left; font-size: 13px; }
    th { background: #f9fafb; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
    .total { font-size: 18px; font-weight: bold; }
  </style>
</head>
<body>
  <div class="grid">
    <div>
      <h1>AutoSphere Tax Invoice / Receipt</h1>
      <div class="muted">Invoice #${escapeHtml(invoice.invoiceNumber)} · Status: ${escapeHtml(invoice.status)}</div>
      <div class="muted">Issued: ${escapeHtml(new Date(invoice.issuedAt).toISOString())}</div>
    </div>
    <div style="text-align:right;">
      <strong>${escapeHtml(invoice.seller?.legalName)}</strong><br />
      <span class="muted">${escapeHtml(invoice.seller?.address)}</span><br />
      <span class="muted">GSTIN: ${escapeHtml(invoice.seller?.gstin)} · SAC: ${escapeHtml(invoice.seller?.sacCode)}</span>
    </div>
  </div>
  <hr style="border:none;border-top:1px solid #e5e7eb;" />
  <div class="grid">
    <div>
      <strong>Billed To</strong><br />
      ${escapeHtml(invoice.customer?.name)}<br />
      <span class="muted">${escapeHtml(invoice.customer?.email)} ${invoice.customer?.phone ? '· ' + escapeHtml(invoice.customer.phone) : ''}</span>
    </div>
    <div>
      <strong>Trip Details</strong><br />
      ${escapeHtml(invoice.vehicleSummary?.name)} ${invoice.vehicleSummary?.registrationNumber ? '(' + escapeHtml(invoice.vehicleSummary.registrationNumber) + ')' : ''}<br />
      <span class="muted">${escapeHtml(invoice.vehicleSummary?.pickupLocation)} → ${escapeHtml(invoice.vehicleSummary?.dropoffLocation)}</span><br />
      <span class="muted">${escapeHtml(new Date(invoice.vehicleSummary?.pickupDate).toISOString().slice(0, 10))} to ${escapeHtml(new Date(invoice.vehicleSummary?.returnDate).toISOString().slice(0, 10))}</span>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th style="text-align:right;">Qty</th>
        <th style="text-align:right;">Rate</th>
        <th style="text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <div style="margin-top: 20px; text-align: right;">
    <div class="muted">Taxable Value: ${escapeHtml(formatInrText(invoice.taxableAmount))}</div>
    <div class="muted">Tax (${escapeHtml(invoice.taxRatePercent)}%): ${escapeHtml(formatInrText(invoice.taxAmount))}</div>
    <div class="total" style="margin-top:6px;">Total Paid: ${escapeHtml(formatInrText(invoice.totalAmount))}</div>
    <div class="muted" style="margin-top:6px;">Refundable Security Deposit (separate): ${escapeHtml(formatInrText(invoice.securityDeposit))}</div>
  </div>
  ${damageSection}
</body>
</html>`;
}

module.exports = {
  getSellerMetadata,
  issueInvoiceForPayment,
  renderInvoiceHtml,
};
