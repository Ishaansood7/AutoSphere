import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4 pt-24 pb-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#e5e7eb] shadow-sm p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#fef3c7] text-[#b58918] flex items-center justify-center mx-auto">
          <Compass className="w-6 h-6" />
        </div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-[#b58918]">
          404 — Page Not Found
        </p>
        <h1 className="text-2xl font-extrabold text-[#111315]">
          Route Not Available
        </h1>
        <p className="text-sm text-[#6b7280] leading-relaxed">
          The page you requested does not exist or has moved.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
