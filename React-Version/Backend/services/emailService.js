const nodemailer = require('nodemailer');

let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_HOST.trim());
}

function getTransporter() {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;

  const config = {
    host: process.env.SMTP_HOST.trim(),
    port,
    secure,
  };

  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    config.auth = {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    };
  }

  cachedTransporter = nodemailer.createTransport(config);
  return cachedTransporter;
}

/**
 * Send a transactional email via SMTP when configured, or log a dev preview
 * in non-production environments (ADR-015). Never logs raw tokens in production.
 */
async function sendMail({ to, subject, text, html }) {
  const from = process.env.EMAIL_FROM || 'AutoSphere <no-reply@autosphere.local>';

  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Transactional email is not configured (SMTP_HOST missing in production)');
    }
    console.info(`[DEV EMAIL] To: ${to} | Subject: ${subject}\n${text}`);
    return { simulated: true, messageId: 'dev-console' };
  }

  const transporter = getTransporter();
  const info = await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  return { simulated: false, messageId: info.messageId };
}

async function sendVerificationEmail({ to, name, verifyUrl }) {
  const safeName = name || 'Driver';
  const subject = 'Verify your AutoSphere email address';
  const text = [
    `Hi ${safeName},`,
    '',
    'Welcome to AutoSphere. Confirm your email address using the link below (valid for 24 hours):',
    verifyUrl,
    '',
    'If you did not create an AutoSphere account, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px;">Verify your AutoSphere email</h2>
      <p>Hi ${safeName},</p>
      <p>Confirm your email address using the button below. This link expires in 24 hours.</p>
      <p style="margin: 24px 0;">
        <a href="${verifyUrl}" style="background: #b58918; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Verify Email Address
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">If the button does not work, copy this link into your browser:<br />${verifyUrl}</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const safeName = name || 'Driver';
  const subject = 'Reset your AutoSphere password';
  const text = [
    `Hi ${safeName},`,
    '',
    'We received a request to reset your AutoSphere password. Use the link below within 30 minutes:',
    resetUrl,
    '',
    'If you did not request a password reset, you can ignore this email and your password will stay unchanged.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px;">Reset your AutoSphere password</h2>
      <p>Hi ${safeName},</p>
      <p>Click the button below to choose a new password. This link is single-use and expires in 30 minutes.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="background: #111315; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">If you did not request this, ignore this email.<br />${resetUrl}</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(amount) || 0));
}

function formatUtcDateLabel(value) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toISOString().slice(0, 10);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function sendBookingConfirmationEmail({
  to,
  name,
  bookingId,
  vehicleName,
  pickupDate,
  returnDate,
  pickupLocation,
  dropoffLocation,
  rentalTotal,
  securityDeposit,
  allowedTotalKm,
  extraKmChargeInr,
}) {
  const safeName = name || 'Driver';
  const shortId = String(bookingId || '').slice(-6).toUpperCase();
  const subject = `Booking Confirmed #${shortId} — ${vehicleName || 'AutoSphere'}`;
  const text = [
    `Hi ${safeName},`,
    '',
    `Your AutoSphere reservation #${shortId} is confirmed!`,
    `Vehicle: ${vehicleName || 'Fleet Vehicle'}`,
    `Dates (UTC): ${formatUtcDateLabel(pickupDate)} to ${formatUtcDateLabel(returnDate)}`,
    `Pickup: ${pickupLocation} | Drop-off: ${dropoffLocation}`,
    `Rental Total: ${formatInr(rentalTotal)} | Refundable Deposit Held: ${formatInr(securityDeposit)}`,
    `Mileage Allowance: ${allowedTotalKm || 250} km total (Extra km: ${formatInr(extraKmChargeInr ?? 12)}/km)`,
    '',
    'Please ensure your Driving License is verified in your Dashboard KYC Vault prior to pickup.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px; color: #b58918;">Booking Confirmed #${escapeHtml(shortId)}</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>Your reservation for <strong>${escapeHtml(vehicleName || 'AutoSphere Vehicle')}</strong> is confirmed.</p>
      <ul>
        <li><strong>Dates (UTC):</strong> ${formatUtcDateLabel(pickupDate)} → ${formatUtcDateLabel(returnDate)}</li>
        <li><strong>Pickup / Drop-off:</strong> ${escapeHtml(pickupLocation)} → ${escapeHtml(dropoffLocation)}</li>
        <li><strong>Rental Paid:</strong> ${formatInr(rentalTotal)} | <strong>Refundable Deposit:</strong> ${formatInr(securityDeposit)}</li>
        <li><strong>Mileage Allowance:</strong> ${Number(allowedTotalKm || 250)} km total (${formatInr(extraKmChargeInr ?? 12)}/km excess)</li>
      </ul>
      <p style="font-size: 13px; color: #4b5563;">Vehicles include active FASTag; highway tolls are billed at actuals on return.</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendBookingCancellationEmail({
  to,
  name,
  bookingId,
  vehicleName,
  reason,
  refundAmount,
}) {
  const safeName = name || 'Driver';
  const shortId = String(bookingId || '').slice(-6).toUpperCase();
  const subject = `Booking Cancelled #${shortId} — AutoSphere`;
  const text = [
    `Hi ${safeName},`,
    '',
    `Your AutoSphere booking #${shortId} (${vehicleName || 'Vehicle'}) has been cancelled.`,
    `Reason: ${reason || 'Cancelled'}`,
    refundAmount > 0 ? `Refund Amount: ${formatInr(refundAmount)}` : 'No payment refund applicable.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px;">Booking Cancelled #${escapeHtml(shortId)}</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>Your booking for <strong>${escapeHtml(vehicleName || 'Vehicle')}</strong> has been cancelled.</p>
      <p><strong>Reason:</strong> ${escapeHtml(reason || 'Cancelled')}</p>
      ${refundAmount > 0 ? `<p><strong>Refund Amount:</strong> ${formatInr(refundAmount)}</p>` : ''}
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendReturnReminderEmail({
  to,
  name,
  bookingId,
  vehicleName,
  returnDate,
  dropoffLocation,
  allowedTotalKm,
  extraKmChargeInr,
}) {
  const safeName = name || 'Driver';
  const shortId = String(bookingId || '').slice(-6).toUpperCase();
  const subject = `Return Reminder #${shortId} — Due ${formatUtcDateLabel(returnDate)}`;
  const text = [
    `Hi ${safeName},`,
    '',
    `Friendly reminder: your AutoSphere rental #${shortId} (${vehicleName || 'Vehicle'}) is scheduled for return on ${formatUtcDateLabel(returnDate)} at ${dropoffLocation}.`,
    `Included Distance: ${allowedTotalKm || 250} km (Extra km: ${formatInr(extraKmChargeInr ?? 12)}/km).`,
    'Please ensure fuel/battery is at pickup level and keys/RC documents are ready for return inspection.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px; color: #b58918;">Return Reminder #${escapeHtml(shortId)}</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>Your rental for <strong>${escapeHtml(vehicleName || 'Vehicle')}</strong> is due back on <strong>${formatUtcDateLabel(returnDate)}</strong> at <strong>${escapeHtml(dropoffLocation)}</strong>.</p>
      <p>Included allowance: ${Number(allowedTotalKm || 250)} km (${formatInr(extraKmChargeInr ?? 12)}/km excess).</p>
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendSettlementSummaryEmail({
  to,
  name,
  bookingId,
  vehicleName,
  totalPendingCharges,
  extraKm,
  extraKmFee,
  tollOrFineFee,
  fuelFee,
  lateFee,
  damageFee,
  dueDeadlineAt,
  depositHeld,
}) {
  const safeName = name || 'Driver';
  const shortId = String(bookingId || '').slice(-6).toUpperCase();
  const subject =
    totalPendingCharges > 0
      ? `Return Charges Due (${formatInr(totalPendingCharges)}) — Booking #${shortId}`
      : `Return Inspection Completed — Booking #${shortId}`;

  const text = [
    `Hi ${safeName},`,
    '',
    `Return inspection for booking #${shortId} (${vehicleName || 'Vehicle'}) is complete.`,
    totalPendingCharges > 0
      ? `Pending Charges: ${formatInr(totalPendingCharges)} (Extra ${extraKm || 0} km: ${formatInr(extraKmFee)}, FASTag/Tolls: ${formatInr(tollOrFineFee)}, Fuel: ${formatInr(fuelFee)}, Late: ${formatInr(lateFee)}, Damage: ${formatInr(damageFee)}).`
      : 'No extra return charges were incurred.',
    totalPendingCharges > 0 && dueDeadlineAt
      ? `Please pay the pending amount in your Dashboard by ${formatUtcDateLabel(dueDeadlineAt)} (7 days) to receive a full ${formatInr(depositHeld)} deposit refund. Unpaid dues after 7 days will be deducted from your deposit.`
      : `Your security deposit of ${formatInr(depositHeld)} is ready for refund.`,
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px;">Return Settlement Summary #${escapeHtml(shortId)}</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      ${
        totalPendingCharges > 0
          ? `<p>Pending post-trip charges: <strong>${formatInr(totalPendingCharges)}</strong>. Please pay in your Dashboard by <strong>${formatUtcDateLabel(dueDeadlineAt)}</strong> to receive your full ${formatInr(depositHeld)} deposit refund.</p>`
          : `<p>Your vehicle passed return inspection with zero pending charges. Your deposit of <strong>${formatInr(depositHeld)}</strong> is ready for refund.</p>`
      }
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

async function sendDepositRefundEmail({
  to,
  name,
  bookingId,
  vehicleName,
  depositRefunded,
  depositDeducted,
  razorpayRefundId,
}) {
  const safeName = name || 'Driver';
  const shortId = String(bookingId || '').slice(-6).toUpperCase();
  const subject = `Security Deposit Refund Processed — Booking #${shortId}`;
  const text = [
    `Hi ${safeName},`,
    '',
    `Your security deposit settlement for booking #${shortId} (${vehicleName || 'Vehicle'}) has been processed.`,
    `Refunded Amount: ${formatInr(depositRefunded)} | Deducted: ${formatInr(depositDeducted)}`,
    razorpayRefundId ? `Refund Reference: ${razorpayRefundId}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111315; line-height: 1.6; max-width: 560px;">
      <h2 style="margin-bottom: 8px; color: #047857;">Security Deposit Refunded #${escapeHtml(shortId)}</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>Refunded: <strong>${formatInr(depositRefunded)}</strong> | Deducted: <strong>${formatInr(depositDeducted)}</strong>.</p>
      ${razorpayRefundId ? `<p style="font-size: 13px; color: #4b5563;">Reference: ${escapeHtml(razorpayRefundId)}</p>` : ''}
    </div>
  `;

  return sendMail({ to, subject, text, html });
}

module.exports = {
  sendMail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendBookingConfirmationEmail,
  sendBookingCancellationEmail,
  sendReturnReminderEmail,
  sendSettlementSummaryEmail,
  sendDepositRefundEmail,
  isSmtpConfigured,
};
