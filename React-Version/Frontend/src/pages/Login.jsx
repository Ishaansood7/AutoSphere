import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSafeNextPath, resolvePostAuthPath } from '../utils/authRedirect';

const PRIMARY_AUTH_IMAGE = '/Assets/Img/front-page.webp';
const FALLBACK_AUTH_IMAGE =
  'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80';

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, user, isAuthenticated, loading } = useAuth();

  const nextParam = searchParams.get('next');
  const safeNext = getSafeNextPath(nextParam);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter your email address and password.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    try {
      const signedInUser = await login({
        email: trimmedEmail,
        password,
      });
      navigate(resolvePostAuthPath(nextParam, signedInUser), { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f5f7] text-[#111315] flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-4">
      <main className="flex-1 flex items-center justify-center py-4">
        <div className="w-full max-w-5xl bg-white rounded-3xl border border-[#e5e7eb] shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: Monochrome Editorial Photo */}
          <div className="hidden lg:flex lg:col-span-6 p-4 bg-white">
            <div className="relative w-full min-h-[540px] rounded-2xl overflow-hidden bg-[#1f2428]">
              <img
                src={imgSrc}
                onError={() => setImgSrc(FALLBACK_AUTH_IMAGE)}
                alt="AutoSphere dark grand tourer by coastal harbor"
                className="w-full h-full object-cover grayscale contrast-115"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 to-transparent"
              />
            </div>
          </div>

          {/* Right Column: Login Form */}
          <div className="lg:col-span-6 px-6 py-8 sm:px-9 lg:px-10 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto space-y-5">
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
                  Sign in to Your Account
                </h1>
                <p className="text-xs text-[#6b7280] mt-1">
                  Manage your bookings and reservations with AutoSphere.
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

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                  >
                    EMAIL ADDRESS
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full border-b border-[#e5e7eb] focus:border-[#b58918] py-2 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent transition"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="login-password"
                      className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280]"
                    >
                      PASSWORD
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-[11px] font-semibold text-[#6b7280] hover:text-[#b58918] transition"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative flex items-center border-b border-[#e5e7eb] focus-within:border-[#b58918] transition">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full py-2 pr-8 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent"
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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition shadow-xs cursor-pointer"
                >
                  {submitting ? 'SIGNING IN...' : 'SIGN IN'}
                </button>
              </form>

              <p className="text-center text-xs text-[#6b7280] pt-1">
                Don&apos;t have an account?{' '}
                <Link
                  to={safeNext ? `/signup?next=${encodeURIComponent(safeNext)}` : '/signup'}
                  className="font-bold text-[#111315] underline hover:text-[#b58918] transition"
                >
                  Register Here!
                </Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-3 flex items-center justify-between gap-2 text-[11px] text-[#9ca3af] shrink-0">
        <p>© 2026 AutoSphere Automotive Group. All rights reserved.</p>
        <div className="flex items-center gap-4">
          <Link to="/faq" className="hover:text-[#4b5563] transition">
            Privacy Policy
          </Link>
          <Link to="/faq" className="hover:text-[#4b5563] transition">
            Terms
          </Link>
        </div>
      </footer>
    </div>
  );
}
