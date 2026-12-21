import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resendVerification, verifyEmail } from '../services/authServices';

const verificationRequests = new Map();

function runVerifyOnce(token) {
  if (!verificationRequests.has(token)) {
    verificationRequests.set(token, verifyEmail(token));
  }
  return verificationRequests.get(token);
}

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const { isAuthenticated, refreshUser } = useAuth();

  const [status, setStatus] = useState(token ? 'verifying' : 'error');
  const [message, setMessage] = useState(
    token ? 'Verifying your email address...' : 'Verification token is missing.'
  );
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;

    runVerifyOnce(token)
      .then(async (data) => {
        if (!active) return;
        setStatus('success');
        setMessage(data?.message || 'Your email address has been verified.');
        if (isAuthenticated) {
          try {
            await refreshUser();
          } catch {
            // Non-blocking refresh
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(err.message || 'This verification link is invalid or has expired.');
      });

    return () => {
      active = false;
    };
  }, [token, isAuthenticated, refreshUser]);

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await resendVerification();
      setMessage(res?.message || 'Verification email sent.');
    } catch (err) {
      setMessage(err.message || 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4 py-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-8 text-center space-y-5">
        {status === 'verifying' && (
          <Loader2 className="w-10 h-10 text-[#b58918] animate-spin mx-auto" />
        )}
        {status === 'success' && (
          <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
        )}
        {status === 'error' && (
          <AlertCircle className="w-11 h-11 text-red-600 mx-auto" />
        )}

        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-[#111315]">
            {status === 'verifying'
              ? 'Verifying Email'
              : status === 'success'
                ? 'Email Verified'
                : 'Verification Failed'}
          </h1>
          <p className="text-sm text-[#6b7280] leading-relaxed">{message}</p>
        </div>

        <div className="pt-2 flex flex-col gap-2.5">
          {status === 'error' && isAuthenticated && (
            <button
              type="button"
              disabled={resending}
              onClick={handleResend}
              className="w-full bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition cursor-pointer"
            >
              {resending ? 'SENDING...' : 'RESEND VERIFICATION EMAIL'}
            </button>
          )}

          <Link
            to={isAuthenticated ? '/dashboard' : '/login'}
            className="w-full inline-flex items-center justify-center bg-[#111315] hover:bg-[#b58918] text-white text-xs font-extrabold uppercase tracking-wider py-3 rounded-lg transition"
          >
            {isAuthenticated ? 'Go to Dashboard' : 'Sign In'}
          </Link>
        </div>
      </div>
    </div>
  );
}
