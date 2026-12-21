const POLICY_VERSION = process.env.POLICY_VERSION || '2026-12-12.1';

function getOperatingEntity() {
  return {
    legalName: process.env.COMPANY_LEGAL_NAME || 'AutoSphere Mobility Pvt. Ltd. (Pre-Launch Entity)',
    brandName: 'AutoSphere',
    address: process.env.COMPANY_ADDRESS || 'Ferozepur Road, Sarabha Nagar, Ludhiana, Punjab 141001',
    gstin: process.env.COMPANY_GSTIN || 'PENDING-CA-REGISTRATION',
    sacCode: process.env.COMPANY_SAC_CODE || '996601',
    supportEmail: process.env.SUPPORT_EMAIL || 'support@autosphere.example.com',
    supportPhone: process.env.SUPPORT_PHONE || '+91 161 400 2890',
    grievanceOfficer: {
      name: process.env.GRIEVANCE_OFFICER_NAME || 'Compliance & Grievance Desk',
      email: process.env.GRIEVANCE_OFFICER_EMAIL || 'grievance@autosphere.example.com',
      sla: process.env.GRIEVANCE_RESPONSE_SLA || 'Acknowledgement within 24 hours; resolution within 15 days',
    },
    accessibilityContact: process.env.ACCESSIBILITY_EMAIL || 'accessibility@autosphere.example.com',
  };
}

function getPublicLegalConfig() {
  const cancelCutoffHours = Number(process.env.BOOKING_CANCEL_CUTOFF_HOURS ?? 24);
  const holdMinutes = Number(process.env.BOOKING_HOLD_MINUTES ?? 15);
  const taxRatePercent = Number(process.env.BOOKING_TAX_RATE_PERCENT ?? 0);
  const kycRetentionDays = Number(process.env.KYC_RETENTION_DAYS ?? 90);

  return {
    policyVersion: POLICY_VERSION,
    entity: getOperatingEntity(),
    rules: {
      currency: 'INR',
      minimumDriverAge: 21,
      minimumLicenseTenureYears: 1,
      holdMinutes: Number.isFinite(holdMinutes) ? holdMinutes : 15,
      cancellationCutoffHours: Number.isFinite(cancelCutoffHours) ? cancelCutoffHours : 24,
      taxRatePercent: Number.isFinite(taxRatePercent) ? taxRatePercent : 0,
      kycRetentionDays: Number.isFinite(kycRetentionDays) ? kycRetentionDays : 90,
      paymentMode: String(process.env.RAZORPAY_MODE || 'test').toLowerCase(),
    },
  };
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderRentalAgreementHtml(booking, user) {
  const entity = getOperatingEntity();
  const vehicle = booking.vehicle || {};
  const breakdown = booking.priceBreakdown || {};
  const acceptedAt = booking.agreementAcceptedAt
    ? new Date(booking.agreementAcceptedAt).toISOString()
    : 'Pending customer acceptance';

  const formatInr = (n) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(
      Number(n) || 0
    );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Rental Agreement - Booking ${escapeHtml(booking._id)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111315; margin: 32px; line-height: 1.5; }
    .card { max-width: 820px; margin: auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 28px; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    h2 { font-size: 15px; margin-top: 22px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
    .meta { color: #4b5563; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #f3f4f6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>AutoSphere Self-Drive Rental Agreement</h1>
    <p class="meta">Booking ID: ${escapeHtml(booking._id)} · Policy Version: ${escapeHtml(POLICY_VERSION)}</p>
    <p class="meta">Operator: ${escapeHtml(entity.legalName)} · ${escapeHtml(entity.address)} · GSTIN: ${escapeHtml(entity.gstin)}</p>

    <h2>1. Renter &amp; Vehicle Details</h2>
    <table>
      <tr><th>Renter</th><td>${escapeHtml(user?.name || '')} (${escapeHtml(user?.email || '')})</td></tr>
      <tr><th>Vehicle</th><td>${escapeHtml(vehicle.brand || '')} ${escapeHtml(vehicle.name || '')} (${escapeHtml(vehicle.registrationNumber || 'Assigned at hub')})</td></tr>
      <tr><th>Pickup (UTC)</th><td>${escapeHtml(new Date(booking.pickupDate).toISOString())} — ${escapeHtml(booking.pickupLocation)}</td></tr>
      <tr><th>Return (UTC)</th><td>${escapeHtml(new Date(booking.returnDate).toISOString())} — ${escapeHtml(booking.dropoffLocation)}</td></tr>
      <tr><th>Daily Mileage Allowance</th><td>${escapeHtml(vehicle.mileageLimitPerDay ?? 250)} km / day</td></tr>
      <tr><th>Accepted Timestamp</th><td>${escapeHtml(acceptedAt)}</td></tr>
    </table>

    <h2>2. Financial Breakdown (INR)</h2>
    <table>
      <tr><th>Protection Plan</th><td>${escapeHtml(booking.protectionPlan || 'basic')} (${formatInr(breakdown.protectionSubtotal || 0)})</td></tr>
      <tr><th>Add-Ons</th><td>${formatInr(breakdown.addonsSubtotal || 0)}</td></tr>
      <tr><th>Service Fee</th><td>${formatInr(breakdown.serviceFee || 0)}</td></tr>
      <tr><th>Tax (${escapeHtml(breakdown.taxRatePercent ?? 0)}%)</th><td>${formatInr(breakdown.taxAmount || 0)}</td></tr>
      <tr><th>Total Rental Payable</th><td><strong>${formatInr(booking.totalPrice)}</strong></td></tr>
      <tr><th>Refundable Security Deposit</th><td><strong>${formatInr(breakdown.securityDeposit ?? vehicle.deposit ?? 5000)}</strong> (settled after return inspection)</td></tr>
    </table>

    <h2>3. Insurance, Damage &amp; Prohibited Use</h2>
    <p class="meta">Third-party statutory motor insurance applies as required under Indian law. Renter liability excess depends on the selected protection plan and excludes unauthorized drivers, racing, off-road misuse, subleasing, or driving under the influence. FASTag tolls and traffic e-challans are borne by the renter.</p>
  </div>
</body>
</html>`;
}

module.exports = {
  POLICY_VERSION,
  getOperatingEntity,
  getPublicLegalConfig,
  renderRentalAgreementHtml,
};

