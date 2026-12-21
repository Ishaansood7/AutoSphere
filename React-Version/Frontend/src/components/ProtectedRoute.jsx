import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading, isAuthenticated, postLogoutRedirect } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-[#e5e7eb] border-t-[#b58918] animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-[#6b7280]">
            Verifying session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (postLogoutRedirect) {
      return <Navigate to={postLogoutRedirect} replace />;
    }
    const next = `${location.pathname}${location.search || ''}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (Array.isArray(roles) && roles.length > 0 && !roles.includes(user?.role)) {
    return (
      <div className="min-h-screen bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-[#111315]">
            Access Restricted
          </h1>
          <p className="text-sm text-[#6b7280] leading-relaxed">
            Your account does not have permission to view this page.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/dashboard"
              className="px-5 py-2.5 rounded-xl bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold transition"
            >
              Go to Dashboard
            </Link>
            <Link
              to="/"
              className="px-5 py-2.5 rounded-xl border border-[#e5e7eb] hover:bg-[#f9fafb] text-[#111315] text-xs font-bold transition"
            >
              Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
