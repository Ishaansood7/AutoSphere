import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { forgotPassword } from '../services/authServices';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await forgotPassword(trimmed);
      setSubmittedMsg(
        data?.message ||
          'If an account with that email exists, a password reset link has been sent.'
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not process your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f5f7] text-[#111315] flex flex-col justify-between px-4 sm:px-6 py-6">
      <main className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-7 sm:p-9 space-y-5">
          <div>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6b7280] hover:text-[#111315] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#111315]">
              Reset Your Password
            </h1>
            <p className="text-xs text-[#6b7280] leading-relaxed">
              Enter the email address associated with your AutoSphere account and we will send you a single-use reset link.
            </p>
          </div>

          {submittedMsg ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs font-semibold text-emerald-900 leading-relaxed">
                  {submittedMsg}
                </p>
              </div>
              <Link
                to="/login"
                className="inline-flex items-center justify-center w-full bg-[#111315] hover:bg-[#b58918] text-white text-xs font-extrabold uppercase tracking-wider py-2.5 rounded-lg transition"
              >
                Return to Sign In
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
                  htmlFor="forgot-email"
                  className="block text-[10px] font-extrabold uppercase tracking-wider text-[#6b7280] mb-1"
                >
                  EMAIL ADDRESS
                </label>
                <div className="relative flex items-center border-b border-[#e5e7eb] focus-within:border-[#b58918] transition">
                  <Mail className="w-4 h-4 text-[#9ca3af] mr-2 shrink-0" />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full py-2 text-sm text-[#111315] placeholder:text-[#9ca3af] focus:outline-none bg-transparent"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition shadow-xs cursor-pointer"
              >
                {submitting ? 'SENDING LINK...' : 'SEND RESET LINK'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
