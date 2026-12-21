import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { resetPassword } from '../services/authServices';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token.trim()) {
      setErrorMsg('Reset token is missing. Please request a new reset link.');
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

    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await resetPassword({ token: token.trim(), password });
      setDoneMsg(
        data?.message || 'Password reset successful. You can now sign in with your new password.'
      );
    } catch (err) {
      setErrorMsg(err.message || 'Reset link is invalid or has expired.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4 py-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-7 sm:p-9 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#fef3c7] text-[#b58918] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[#111315]">
              Choose a New Password
            </h1>
            <p className="text-xs text-[#6b7280]">AutoSphere Account Security</p>
          </div>
        </div>

        {!token.trim() ? (
          <div className="space-y-4">
            <p
              role="alert"
              className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3"
            >
              This password reset link is incomplete or invalid.
            </p>
            <Link
              to="/forgot-password"
              className="inline-flex items-center justify-center w-full bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition"
            >
              Request a New Reset Link
            </Link>
          </div>
        ) : doneMsg ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-emerald-900 leading-relaxed">
                {doneMsg}
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center justify-center w-full bg-[#111315] hover:bg-[#b58918] text-white text-xs font-extrabold uppercase tracking-wider py-2.5 rounded-lg transition"
            >
              Sign In Now
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              >
                {errorMsg}
              </p>
            )}

            <div>
              <label
                htmlFor="reset-password"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
              >
                NEW PASSWORD (MIN 8 CHARACTERS)
              </label>
              <div className="relative flex items-center border-b border-[#e5e7eb] focus-within:border-[#b58918] transition">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full py-2 pr-8 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="text-[#9ca3af] hover:text-[#374151] p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
              >
                CONFIRM NEW PASSWORD
              </label>
              <input
                id="reset-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full border-b border-[#e5e7eb] focus:border-[#b58918] py-2 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent transition"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition shadow-xs cursor-pointer"
            >
              {submitting ? 'UPDATING PASSWORD...' : 'UPDATE PASSWORD'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
