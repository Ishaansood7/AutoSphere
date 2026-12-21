import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const ROUTE_META = [
  {
    match: (p) => p === '/',
    title: 'AutoSphere | Self-Drive Car Rentals in INR',
    description:
      'Reserve luxury sedans, SUVs, and EVs across Ludhiana and Chandigarh with server-verified availability and transparent INR pricing.',
  },
  {
    match: (p) => p.startsWith('/cars'),
    title: 'Fleet Catalog | AutoSphere',
    description:
      'Browse real-time vehicle inventory, daily INR rates, transmission, seats, and pickup availability across AutoSphere hubs.',
  },
  {
    match: (p) => p.startsWith('/booking'),
    title: 'Reserve Vehicle & Checkout | AutoSphere',
    description:
      'Configure dates, protection plan, add-ons, and complete INR Razorpay checkout with 15-minute hold protection.',
  },
  {
    match: (p) => p.startsWith('/my-bookings'),
    title: 'My Bookings & Receipts | AutoSphere',
    description:
      'Track upcoming reservations, complete pending payments, download GST invoices, or cancel eligible bookings.',
  },
  {
    match: (p) => p.startsWith('/invoices'),
    title: 'Tax Invoice & Receipt | AutoSphere',
    description: 'View and print your official AutoSphere INR rental receipt and invoice.',
  },
  {
    match: (p) => p.startsWith('/dashboard'),
    title: 'Driver Dashboard | AutoSphere',
    description: 'Overview of active reservations, INR spend, account verification, and rental history.',
  },
  {
    match: (p) => p.startsWith('/admin'),
    title: 'Admin Operations Console | AutoSphere',
    description: 'Manage fleet vehicles, reservations, customer accounts, contact inbox, refunds, and audit logs.',
  },
  {
    match: (p) => p.startsWith('/contact'),
    title: 'Contact Support | AutoSphere',
    description: 'Reach AutoSphere concierge desks in Ludhiana and Chandigarh for booking help.',
  },
  {
    match: (p) => p.startsWith('/about'),
    title: 'About AutoSphere | Modern Mobility in Punjab',
    description: 'Learn about AutoSphere fleet readiness standards, direct booking experience, and regional service hubs.',
  },
  {
    match: (p) => p.startsWith('/faq'),
    title: 'Frequently Asked Questions | AutoSphere',
    description: 'Answers about vehicle eligibility, INR quotes, 15-minute holds, deposits, and cancellations.',
  },
  {
    match: (p) => p.startsWith('/terms'),
    title: 'Terms & Conditions | AutoSphere',
    description: 'Platform terms governing vehicle reservations, eligibility, permitted use, and payments.',
  },
  {
    match: (p) => p.startsWith('/privacy'),
    title: 'Privacy Policy | AutoSphere',
    description: 'How AutoSphere collects, stores, and safeguards personal information and booking records.',
  },
  {
    match: (p) => p.startsWith('/refund-policy'),
    title: 'Cancellation & Refund Policy | AutoSphere',
    description: 'Details on our 24-hour confirmed cancellation cutoff, hold expiry, and Razorpay refund timelines.',
  },
  {
    match: (p) => p.startsWith('/rental-agreement'),
    title: 'Standard Rental Agreement | AutoSphere',
    description: 'Self-drive rental handover terms covering security deposits, mileage, fuel, and damage responsibility.',
  },
  {
    match: (p) => p.startsWith('/accessibility'),
    title: 'Accessibility Statement | AutoSphere',
    description: 'AutoSphere WCAG 2.1 Level AA accessibility commitment and assistive support contact.',
  },
  {
    match: (p) => p.startsWith('/admin/hubs'),
    title: 'Active Hubs & GPS | AutoSphere Admin',
    description: 'Manage active rental hub locations and GPS coordinates across India.',
  },
  {
    match: (p) => p.startsWith('/admin/loyalty'),
    title: 'Loyalty Cards & Rewards | AutoSphere Admin',
    description: 'Issue, configure rules, and manage AutoSphere loyalty cards and member tiers.',
  },
  {
    match: (p) => p.startsWith('/admin/pricing'),
    title: 'Dynamic Pricing & Hub Surge | AutoSphere Admin',
    description: 'Configure hub-wise surge, weekend, seasonal, demand, and duration pricing rules.',
  },
  {
    match: (p) => p.startsWith('/admin/kyc'),
    title: 'KYC Document Review | AutoSphere Admin',
    description: 'Review encrypted driver license and government ID submissions securely with audit logging.',
  },
  {
    match: (p) => p.startsWith('/login'),
    title: 'Sign In | AutoSphere',
    description: 'Sign in securely to your AutoSphere driver or administrator account.',
  },
  {
    match: (p) => p.startsWith('/signup'),
    title: 'Create Account | AutoSphere',
    description: 'Create an AutoSphere driver account to reserve vehicles and manage trips.',
  },
];

function upsertMetaTag(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export default function PageMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const normalized = pathname.toLowerCase();
    const matched = ROUTE_META.find((entry) => entry.match(normalized)) || {
      title: 'AutoSphere | Self-Drive Car Rentals',
      description: 'Transparent INR self-drive vehicle bookings and fleet management.',
    };

    document.title = matched.title;
    upsertMetaTag('name', 'description', matched.description);
    upsertMetaTag('property', 'og:title', matched.title);
    upsertMetaTag('property', 'og:description', matched.description);
    upsertMetaTag('property', 'og:type', 'website');

    if (typeof window !== 'undefined') {
      const canonical = `${window.location.origin}${pathname}`;
      upsertCanonicalLink(canonical);
      upsertMetaTag('property', 'og:url', canonical);
      upsertMetaTag('property', 'og:image', `${window.location.origin}/Assets/Img/front-page.webp`);
    }
  }, [pathname]);

  return null;
}
