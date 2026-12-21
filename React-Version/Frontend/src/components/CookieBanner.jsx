import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

const STORAGE_KEY = 'autosphere_cookie_consent_v1';

function readStoredConsent() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      essential: true,
      analytics: Boolean(parsed.analytics),
      updatedAt: parsed.updatedAt || null,
    };
  } catch {
    return null;
  }
}

export default function CookieBanner() {
  const [consent, setConsent] = useState(() => readStoredConsent());
  const [isOpen, setIsOpen] = useState(() => readStoredConsent() === null);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(() => {
    const existing = readStoredConsent();
    return existing ? Boolean(existing.analytics) : false;
  });

  useEffect(() => {
    const handleOpen = () => {
      const existing = readStoredConsent();
      setAnalyticsEnabled(existing ? Boolean(existing.analytics) : false);
      setShowCustomize(true);
      setIsOpen(true);
    };

    window.addEventListener('autosphere:open-cookie-preferences', handleOpen);
    return () => window.removeEventListener('autosphere:open-cookie-preferences', handleOpen);
  }, []);

  const savePreference = (analyticsChoice) => {
    const next = {
      essential: true,
      analytics: Boolean(analyticsChoice),
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('autosphere:cookie-consent-changed', { detail: next }));
    } catch {
      // Ignore storage quota errors in restricted browsers
    }
    setConsent(next);
    setAnalyticsEnabled(Boolean(analyticsChoice));
    setIsOpen(false);
    setShowCustomize(false);
  };

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Cookie and privacy preferences"
      className="fixed bottom-4 left-4 right-4 z-[85] max-w-2xl mx-auto bg-[#111315] text-white border border-white/15 rounded-2xl shadow-2xl p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#b58918]/20 border border-[#b58918]/40 flex items-center justify-center shrink-0 mt-0.5">
            <Cookie className="w-4 h-4 text-[#f5d061]" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold tracking-tight text-white">
              Cookie &amp; Privacy Preferences
            </h2>
            <p className="text-xs text-[#d1d5db] leading-relaxed">
              AutoSphere uses strictly necessary session cookies for sign-in security and booking holds. Optional analytics stay disabled unless you opt in.{' '}
              <Link to="/privacy" className="underline text-[#f5d061] hover:text-white font-semibold">
                Privacy Policy
              </Link>
            </p>
          </div>
        </div>
        {consent && (
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close cookie preferences"
            className="text-[#9ca3af] hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showCustomize && (
        <div className="mt-4 pt-3 border-t border-white/10 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-3 bg-white/5 rounded-xl px-3 py-2">
            <div>
              <p className="font-bold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Strictly Necessary Cookies</span>
              </p>
              <p className="text-[11px] text-[#9ca3af]">
                Required for HttpOnly session refresh, CSRF protection, and reservation state. Always active.
              </p>
            </div>
            <span className="text-[11px] font-bold text-emerald-300 shrink-0">Always On</span>
          </div>

          <label className="flex items-center justify-between gap-3 bg-white/5 rounded-xl px-3 py-2 cursor-pointer">
            <div>
              <p className="font-bold text-white">Optional Performance Analytics</p>
              <p className="text-[11px] text-[#9ca3af]">
                Helps measure fleet search latency and booking completion. Disabled by default.
              </p>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#b58918] cursor-pointer shrink-0"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowCustomize((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/20 text-xs font-bold text-[#e5e7eb] hover:bg-white/10 transition"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{showCustomize ? 'Hide Options' : 'Customize'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => savePreference(false)}
            className="px-3.5 py-1.5 rounded-xl border border-white/25 text-xs font-bold text-white hover:bg-white/10 transition"
          >
            Essential Only
          </button>
          {showCustomize ? (
            <button
              type="button"
              onClick={() => savePreference(analyticsEnabled)}
              className="px-4 py-1.5 rounded-xl bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-bold transition"
            >
              Save Preferences
            </button>
          ) : (
            <button
              type="button"
              onClick={() => savePreference(true)}
              className="px-4 py-1.5 rounded-xl bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-bold transition"
            >
              Accept All
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
