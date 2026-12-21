import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Building2, FileText, ShieldCheck } from 'lucide-react';
import api from '../services/api';

const POLICY_DOCS = {
  terms: {
    eyebrow: 'Legal Policy',
    title: 'Terms & Conditions',
    effective: 'Effective 2026-12-12 (Engineering pre-launch policy aligned with codebase behavior)',
    intro:
      'These Terms & Conditions govern access to the AutoSphere reservation platform and vehicle rental bookings priced in Indian Rupees (INR).',
    sections: [
      {
        heading: '1. Driver Eligibility',
        body: 'Drivers must be at least 21 years old, hold a valid original government-issued driving license (held for at least 1 year), and present an original government photo ID at pickup matching the primary booking holder.',
      },
      {
        heading: '2. Reservations & 15-Minute Pending Holds',
        body: 'Submitting the reservation form places a temporary Pending hold on the vehicle for 15 minutes while Razorpay checkout is completed. Unpaid holds expire automatically to free calendar dates for other drivers.',
      },
      {
        heading: '3. Pricing & Payment Authority',
        body: 'All daily rates, protection plans, add-ons, flat platform service fees (INR 199 default), applicable taxes, and refundable security deposits are calculated server-side in INR. Online payments are currently operating in Razorpay Test Mode prior to commercial launch.',
      },
      {
        heading: '4. Permitted Use & Restrictions',
        body: 'Vehicles are strictly for lawful passenger travel. Commercial subleasing, racing, timed rallies, overloaded carriage, off-road stunt use, and driving under the influence are strictly prohibited.',
      },
    ],
  },
  privacy: {
    eyebrow: 'Privacy & Data Protection',
    title: 'Privacy Policy',
    effective: 'Effective 2026-12-12 (India DPDP Act 2023 aligned draft)',
    intro:
      'AutoSphere collects only the information necessary to authenticate your account, calculate rental quotes, prevent double bookings, process payments via Razorpay, and respond to support inquiries.',
    sections: [
      {
        heading: '1. Data We Collect',
        body: 'When you register, book, or contact us, we store your name, email address, normalized phone number, hashed password (bcrypt cost 12 — never plaintext), booking dates/locations, support messages, and gateway payment/invoice references. AutoSphere never stores raw card numbers, CVVs, or UPI PINs.',
      },
      {
        heading: '2. Authentication & Session Cookies',
        body: 'Access JWTs remain in application memory only. An HttpOnly SameSite=Lax refresh cookie scoped to /api/auth keeps your signed-in session active safely without exposing tokens to client scripts.',
      },
      {
        heading: '3. Third-Party Processors',
        body: 'Payment processing is delegated to Razorpay under its security & privacy terms. Transactional emails (verification and password reset) are dispatched over configured SMTP providers.',
      },
      {
        heading: '4. Your Rights & Support Contact',
        body: 'You can inspect your reservations on Dashboard and My Bookings or request correction/deletion by contacting our support desk via Contact Us. Final Data Protection Officer & statutory retention schedules will be published before public launch (Phase 7).',
      },
    ],
  },
  'refund-policy': {
    eyebrow: 'Cancellations & Refunds',
    title: 'Cancellation & Refund Policy',
    effective: 'Matches live backend cancellation rules (`bookingController.js`)',
    intro:
      'Our cancellation window and refund eligibility rules match the automated checks enforced on the server when cancelling a booking.',
    sections: [
      {
        heading: '1. Unpaid Pending Holds',
        body: 'Unpaid Pending bookings can be cancelled at any time before pickup with zero cancellation fee, or automatically expire after 15 minutes.',
      },
      {
        heading: '2. Confirmed Bookings — 24-Hour Cutoff',
        body: 'Confirmed paid bookings cancelled at least 24 hours before the scheduled UTC pickup time qualify for a 100% rental refund (0 cancellation fee).',
      },
      {
        heading: '3. Late Cancellations (Within 24 Hours of Pickup)',
        body: 'Self-service cancellation for Confirmed bookings is closed once pickup is fewer than 24 hours away (0% automated refund). Contact Support for exceptional admin review.',
      },
      {
        heading: '4. Refund Processing & Security Deposits',
        body: 'Admin-approved refunds are dispatched in INR back to the original payment method through Razorpay. Refundable security deposits are disclosed separately and released after vehicle return inspection.',
      },
    ],
  },
  'rental-agreement': {
    eyebrow: 'Handover Terms',
    title: 'Standard Self-Drive Rental Agreement',
    effective: 'Matches checkout acceptance & invoice summary terms',
    intro:
      'By accepting checkout terms before booking, you agree to the following self-drive vehicle handover and return conditions.',
    sections: [
      {
        heading: '1. Handover Inspection & Documents',
        body: 'Before key handover at Ludhiana Hub or Chandigarh Lounge, staff inspect the vehicle exterior/interior and verify your original driving license and government photo ID.',
      },
      {
        heading: '2. Security Deposit',
        body: 'A refundable security deposit (typically INR 5,000 per vehicle, displayed on your quote and invoice) is held separately from rental fees to cover excess mileage, refueling shortfalls, traffic e-challans, or verified physical damage.',
      },
      {
        heading: '3. Daily Mileage & Extensions',
        body: 'Each vehicle listing specifies a daily mileage allowance (250 km/day standard). Trip extensions require availability re-verification via My Bookings prior to your scheduled return timestamp.',
      },
      {
        heading: '4. Traffic Fines & Toll Charges',
        body: 'FASTag tolls, interstate border permits, parking charges, and traffic violations incurred during the rental window are the responsibility of the renter.',
      },
      {
        heading: '5. Insurance Coverage, Liability & Exclusions',
        body: 'Every fleet vehicle carries statutory third-party motor liability coverage. Selected protection plans (Basic, Standard, or Zero-Dep) limit renter out-of-pocket collision liability up to the plan excess, excluding: driving under the influence, unauthorized or unlicensed drivers, commercial subleasing, racing/stunt driving, off-road or water-logged engine damage, and negligence with keys or vehicle security.',
      },
    ],
  },
  accessibility: {
    eyebrow: 'Accessibility Statement',
    title: 'Web Accessibility & WCAG 2.1 AA',
    effective: 'Continuous engineering commitment — verified with keyboard & screen-reader audits',
    intro:
      'AutoSphere is committed to making our vehicle discovery, booking, dashboard, and legal flows usable for everyone, including drivers using assistive technologies.',
    sections: [
      {
        heading: '1. Standards & Conformance Target',
        body: 'We target WCAG 2.1 Level AA across public marketing pages, fleet search, booking checkout, My Bookings, and Driver Dashboard, including visible focus indicators, skip-to-content landmarks, semantic headings, and keyboard-accessible controls.',
      },
      {
        heading: '2. Assistive Technology Support',
        body: 'Interactive dialogs, forms, and status banners use ARIA labels, explicit form labels, and high-contrast typography. Tab order follows logical reading flow across desktop and mobile viewports.',
      },
      {
        heading: '3. Report an Accessibility Barrier',
        body: 'If you encounter an accessibility barrier or need an alternate format for a rental agreement or tax invoice, please write to our accessibility desk listed below or reach us through Contact Us.',
      },
    ],
  },
};

const POLICY_TABS = [
  { key: 'terms', to: '/terms', label: 'Terms' },
  { key: 'privacy', to: '/privacy', label: 'Privacy Policy' },
  { key: 'refund-policy', to: '/refund-policy', label: 'Cancellations & Refunds' },
  { key: 'rental-agreement', to: '/rental-agreement', label: 'Rental Agreement' },
  { key: 'accessibility', to: '/accessibility', label: 'Accessibility' },
];

export default function Legal({ docKey = 'terms' }) {
  const doc = POLICY_DOCS[docKey] || POLICY_DOCS.terms;
  const [legalConfig, setLegalConfig] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.get('/legal/config');
        if (active && res.data?.entity) {
          setLegalConfig(res.data);
        }
      } catch {
        // Fallback to static copy if offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const entity = legalConfig?.entity;

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#111315] pt-28 sm:pt-32 pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#111315] hover:text-[#b58918] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>

          <div className="flex flex-wrap gap-2">
            {POLICY_TABS.map((tab) => (
              <Link
                key={tab.key}
                to={tab.to}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  tab.key === docKey
                    ? 'bg-[#111315] text-white border-[#111315]'
                    : 'bg-white text-[#4b5563] border-[#e5e7eb] hover:text-[#111315]'
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </div>

        <article className="bg-white rounded-3xl border border-[#e5e7eb] p-6 sm:p-10 shadow-xs space-y-8">
          <header className="space-y-3 border-b border-[#e5e7eb] pb-6">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#b58918]">
              <ShieldCheck className="w-4 h-4" />
              <span>{doc.eyebrow}</span>
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#111315] tracking-tight">
              {doc.title}
            </h1>
            <p className="text-xs font-semibold text-[#6b7280]">{doc.effective}</p>
            <p className="text-sm sm:text-base text-[#374151] leading-relaxed">{doc.intro}</p>
          </header>

          <div className="space-y-6">
            {doc.sections.map((section) => (
              <section key={section.heading} className="space-y-2">
                <h2 className="text-base sm:text-lg font-extrabold text-[#111315] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#b58918] shrink-0" />
                  <span>{section.heading}</span>
                </h2>
                <p className="text-sm text-[#4b5563] leading-relaxed pl-6">{section.body}</p>
              </section>
            ))}
          </div>

          {entity && (
            <section className="rounded-2xl bg-[#f9fafb] border border-[#e5e7eb] p-4 sm:p-5 space-y-2 text-xs text-[#374151]">
              <p className="font-extrabold text-[#111315] flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#b58918]" />
                <span>Operating Entity &amp; Grievance Redressal (Policy {legalConfig?.policyVersion || '2026-04-v1'})</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <p><span className="font-semibold text-[#111315]">Entity:</span> {entity.legalName}</p>
                <p><span className="font-semibold text-[#111315]">GSTIN / SAC:</span> {entity.gstin} (SAC {entity.sacCode})</p>
                <p><span className="font-semibold text-[#111315]">Registered Address:</span> {entity.address}</p>
                <p><span className="font-semibold text-[#111315]">Support Desk:</span> {entity.supportEmail} | {entity.supportPhone}</p>
                <p className="sm:col-span-2">
                  <span className="font-semibold text-[#111315]">Grievance Officer (DPDP Act 2023):</span>{' '}
                  {entity.grievanceOfficer?.name} ({entity.grievanceOfficer?.email}) — {entity.grievanceOfficer?.sla}.{' '}
                  <span className="font-semibold text-[#111315]">Accessibility:</span> {entity.accessibilityContact}
                </p>
              </div>
            </section>
          )}

          <footer className="pt-6 border-t border-[#e5e7eb] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6b7280]">
            <span>Pre-launch entity &amp; GSTIN placeholders require counsel and CA sign-off prior to commercial launch.</span>
            <Link to="/contact" className="font-bold text-[#b58918] hover:underline">
              Questions? Contact Support →
            </Link>
          </footer>
        </article>
      </div>
    </main>
  );
}
