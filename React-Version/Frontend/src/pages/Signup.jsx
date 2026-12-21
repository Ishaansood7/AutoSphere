import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSafeNextPath, resolvePostAuthPath } from '../utils/authRedirect';

const PRIMARY_AUTH_IMAGE = '/Assets/Img/front-page.webp';
const FALLBACK_AUTH_IMAGE =
  'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80';

export default function Signup() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register, user, isAuthenticated, loading } = useAuth();

  const nextParam = searchParams.get('next');
  const safeNext = getSafeNextPath(nextParam);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [agreedPrivacy, setAgreedPrivacy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [imgSrc, setImgSrc] = useState(PRIMARY_AUTH_IMAGE);

  useEffect(() => {
    if (!loading && isAuthenticated && user) {
      navigate(resolvePostAuthPath(nextParam, user), { replace: true });
    }
  }, [loading, isAuthenticated, user, nextParam, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPhone || !password || !confirmPassword) {
      setErrorMsg('Please complete all required fields.');
      return;
    }
    if (trimmedName.length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (!agreedTerms || !agreedPrivacy) {
      setErrorMsg('Please accept both the Terms and Conditions and the Privacy Policy separately.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    try {
      const createdUser = await register({
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
        termsAccepted: true,
        privacyAccepted: true,
      });
      navigate(resolvePostAuthPath(nextParam, createdUser), { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f5f7] text-[#111315] flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-4">
      <main className="flex-1 flex items-center justify-center py-4">
        <div className="w-full max-w-5xl bg-white rounded-3xl border border-[#e5e7eb] shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: Signup Form */}
          <div className="lg:col-span-6 px-6 py-7 sm:px-9 lg:px-10 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto space-y-4">
              <div>
                <Link
                  to="/"
                  className="text-xl lg:text-2xl font-extrabold tracking-tight text-[#111315]"
                >
                  AutoSphere
                </Link>
                <p className="text-[10px] font-medium tracking-[0.22em] text-[#9ca3af]">
                  Intelligence in Motion.
                </p>
              </div>

              <div>
                <h1 className="text-xl lg:text-2xl font-extrabold tracking-tight text-[#111315]">
                  Create Your Account
                </h1>
                <p className="text-xs text-[#6b7280] mt-1">
                  Join the evolution of travel with AutoSphere.
                </p>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
                >
                  {errorMsg}
                </p>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                <div>
                  <label
                    htmlFor="signup-name"
                    className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                  >
                    FULL NAME
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full border-b border-[#e5e7eb] focus:border-[#b58918] py-1.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="signup-email"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                    >
                      EMAIL ADDRESS
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full border-b border-[#e5e7eb] focus:border-[#b58918] py-1.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="signup-phone"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                    >
                      PHONE NUMBER
                    </label>
                    <input
                      id="signup-phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full border-b border-[#e5e7eb] focus:border-[#b58918] py-1.5 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent transition"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                  >
                    PASSWORD (MIN 8 CHARACTERS)
                  </label>
                  <div className="relative flex items-center border-b border-[#e5e7eb] focus-within:border-[#b58918] transition">
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full py-1.5 pr-8 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="text-[#9ca3af] hover:text-[#374151] p-1 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                  >
                    CONFIRM PASSWORD
                  </label>
                  <div className="relative flex items-center border-b border-[#e5e7eb] focus-within:border-[#b58918] transition">
                    <input
                      id="signup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full py-1.5 pr-8 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="text-[#9ca3af] hover:text-[#374151] p-1 cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-start gap-2 text-[11px] text-[#6b7280] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreedTerms}
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      className="mt-0.5 w-3.5 h-3.5 rounded border-[#d1d5db] accent-[#b58918] cursor-pointer shrink-0"
                    />
                    <span>
                      I agree to the{' '}
                      <Link
                        to="/terms"
                        className="underline font-semibold text-[#374151] hover:text-[#111315]"
                      >
                        Terms and Conditions
                      </Link>{' '}
                      and{' '}
                      <Link
                        to="/rental-agreement"
                        className="underline font-semibold text-[#374151] hover:text-[#111315]"
                      >
                        Standard Rental Agreement
                      </Link>
                      .
                    </span>
                  </label>

                  <label className="flex items-start gap-2 text-[11px] text-[#6b7280] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreedPrivacy}
                      onChange={(e) => setAgreedPrivacy(e.target.checked)}
                      className="mt-0.5 w-3.5 h-3.5 rounded border-[#d1d5db] accent-[#b58918] cursor-pointer shrink-0"
                    />
                    <span>
                      I consent to the{' '}
                      <Link
                        to="/privacy"
                        className="underline font-semibold text-[#374151] hover:text-[#111315]"
                      >
                        Privacy Policy
                      </Link>{' '}
                      and processing of my booking &amp; identity details under the India DPDP Act 2023.
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition shadow-xs cursor-pointer"
                >
                  {submitting ? 'CREATING ACCOUNT...' : 'CREATE ACCOUNT'}
                </button>
              </form>

              <p className="text-center text-xs text-[#6b7280] pt-1">
                Already have an account?{' '}
                <Link
                  to={safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login'}
                  className="font-bold text-[#111315] underline hover:text-[#b58918] transition"
                >
                  Sign In
                </Link>
              </p>
            </div>
          </div>

          {/* Right Column: Monochrome Editorial Photo */}
          <div className="hidden lg:flex lg:col-span-6 p-4 bg-white">
            <div className="relative w-full min-h-[560px] rounded-2xl overflow-hidden bg-[#1f2428]">
              <img
                src={imgSrc}
                onError={() => setImgSrc(FALLBACK_AUTH_IMAGE)}
                alt="AutoSphere sports coupe in alpine landscape"
                className="w-full h-full object-cover grayscale contrast-110"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent"
              />
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-3 flex items-center justify-between gap-2 text-[11px] text-[#9ca3af] shrink-0">
        <p>© 2026 AutoSphere Automotive Group. All rights reserved.</p>
        <div className="flex items-center gap-4">
          <Link to="/privacy" className="hover:text-[#4b5563] transition">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-[#4b5563] transition">
            Terms
          </Link>
        </div>
      </footer>
    </div>
  );
}
