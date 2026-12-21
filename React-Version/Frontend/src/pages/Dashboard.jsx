import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  Download,
  FileText,
  HelpCircle,
  Home,
  IndianRupee,
  LayoutGrid,
  LifeBuoy,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UploadCloud,
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import PaymentStep from "../components/PaymentStep";
import {
  deleteMyAccount,
  exportMyData,
  getMyKycDocuments,
  getMyLoyaltyProfile,
  resendVerification,
  uploadKycDocument,
} from "../services/authServices";
import { getMyBookings } from "../services/bookingServices";
import { getMyPayments } from "../services/paymentServices";
import {
  formatINR,
  formatLocalDateTime,
  formatUTCDate,
  resolveMediaUrl,
} from "../utils/formatters";

const BOOKING_STATUS_BADGE = {
  Pending: "bg-amber-50 text-amber-800 border-amber-200",
  Confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Active: "bg-blue-50 text-blue-700 border-blue-200",
  Completed: "bg-slate-100 text-slate-700 border-slate-200",
  Cancelled: "bg-red-50 text-red-700 border-red-200",
};

function formatCurrentLocalTime(date) {
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
}

export default function Dashboard() {
  const { user, isAdmin, logout } = useAuth();

  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [loggingOut, setLoggingOut] = useState(false);
  const [verifySending, setVerifySending] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState("");
  const [kycDocs, setKycDocs] = useState([]);
  const [kycType, setKycType] = useState("driving_license");
  const [kycNumber, setKycNumber] = useState("");
  const [kycAuthority, setKycAuthority] = useState("");
  const [kycExpiry, setKycExpiry] = useState("");
  const [kycConsent, setKycConsent] = useState(false);
  const [kycFile, setKycFile] = useState(null);
  const [kycSubmitting, setKycSubmitting] = useState(false);
  const [kycFeedback, setKycFeedback] = useState("");
  const [kycError, setKycError] = useState("");
  const [exportingData, setExportingData] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [loyalty, setLoyalty] = useState(null);
  const [loyaltyCards, setLoyaltyCards] = useState([]);
  const [payingSettlementId, setPayingSettlementId] = useState(null);
  const [payingBalanceId, setPayingBalanceId] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchAccountData = useCallback(async () => {
    const [bookingsRes, paymentsRes, kycRes, loyaltyRes] = await Promise.all([
      getMyBookings(),
      getMyPayments(),
      getMyKycDocuments().catch(() => ({ documents: [] })),
      getMyLoyaltyProfile().catch(() => ({ loyalty: null })),
    ]);
    return {
      bookingsList: Array.isArray(bookingsRes?.bookings) ? bookingsRes.bookings : [],
      paymentsList: Array.isArray(paymentsRes?.payments) ? paymentsRes.payments : [],
      kycList: Array.isArray(kycRes?.documents) ? kycRes.documents : [],
      loyaltyData: loyaltyRes?.loyalty || null,
      loyaltyCardsList: Array.isArray(loyaltyRes?.cards) ? loyaltyRes.cards : [],
    };
  }, []);

  const retryLoad = async () => {
    setLoadingData(true);
    setLoadError("");
    try {
      const { bookingsList, paymentsList, kycList, loyaltyData, loyaltyCardsList } = await fetchAccountData();
      setBookings(bookingsList);
      setPayments(paymentsList);
      setKycDocs(kycList);
      setLoyalty(loyaltyData);
      setLoyaltyCards(loyaltyCardsList);
    } catch (err) {
      setLoadError(
        err?.response?.data?.message ||
          err.message ||
          "Could not load your reservation records."
      );
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { bookingsList, paymentsList, kycList, loyaltyData, loyaltyCardsList } = await fetchAccountData();
        if (active) {
          setBookings(bookingsList);
          setPayments(paymentsList);
          setKycDocs(kycList);
          setLoyalty(loyaltyData);
          setLoyaltyCards(loyaltyCardsList);
          setLoadError("");
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err?.response?.data?.message ||
              err.message ||
              "Could not load your reservation records."
          );
        }
      } finally {
        if (active) setLoadingData(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchAccountData]);

  const invoiceByBookingId = useMemo(() => {
    const map = new Map();
    for (const p of payments) {
      const bookingId = p.booking?._id || p.booking;
      if (bookingId && p.invoice?._id && !map.has(String(bookingId))) {
        map.set(String(bookingId), p.invoice);
      }
    }
    return map;
  }, [payments]);

  const { activeQueue, historyItems, stats } = useMemo(() => {
    const activeStatuses = new Set(["Pending", "Confirmed", "Active"]);
    const activeList = bookings.filter((b) => activeStatuses.has(b.status));
    const pastList = bookings.filter((b) => !activeStatuses.has(b.status));

    const confirmedOrActiveCount = bookings.filter(
      (b) => b.status === "Confirmed" || b.status === "Active"
    ).length;
    const pendingHoldCount = bookings.filter((b) => b.status === "Pending").length;
    const completedCount = bookings.filter((b) => b.status === "Completed").length;

    const totalNetSpendInr = payments.reduce((sum, p) => {
      if (
        p.status === "Captured" ||
        p.status === "PartiallyRefunded" ||
        p.status === "Refunded"
      ) {
        const net = Math.max(0, (Number(p.amount) || 0) - (Number(p.refundedAmount) || 0));
        return sum + net;
      }
      return sum;
    }, 0);

    return {
      activeQueue: activeList,
      historyItems: pastList,
      stats: {
        confirmedOrActiveFormatted: String(confirmedOrActiveCount).padStart(2, "0"),
        pendingHoldFormatted: String(pendingHoldCount).padStart(2, "0"),
        completedFormatted: String(completedCount).padStart(2, "0"),
        totalNetSpendInr,
      },
    };
  }, [bookings, payments]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout("/");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleKycSubmit = async (e) => {
    e.preventDefault();
    setKycError("");
    setKycFeedback("");
    if (!kycNumber.trim() || !kycExpiry || !kycFile) {
      setKycError("Please enter document number, expiry date, and choose a JPG/PNG/WebP image.");
      return;
    }
    if (!kycConsent) {
      setKycError("Please confirm KYC verification consent before uploading.");
      return;
    }

    setKycSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("documentType", kycType);
      formData.append("documentNumber", kycNumber.trim());
      if (kycAuthority.trim()) formData.append("issuingAuthority", kycAuthority.trim());
      formData.append("expiryDate", kycExpiry);
      formData.append("consentAccepted", "true");
      formData.append("image", kycFile);

      const res = await uploadKycDocument(formData);
      if (res?.document) {
        setKycDocs((prev) => [res.document, ...prev]);
      }
      setKycNumber("");
      setKycAuthority("");
      setKycExpiry("");
      setKycFile(null);
      setKycConsent(false);
      setKycFeedback("KYC document encrypted and submitted for admin verification.");
    } catch (err) {
      setKycError(err?.response?.data?.message || err.message || "Failed to upload KYC document.");
    } finally {
      setKycSubmitting(false);
    }
  };

  const handleExportData = async () => {
    setExportingData(true);
    try {
      const payload = await exportMyData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "autosphere-data-export.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setLoadError(err?.response?.data?.message || err.message || "Could not export account data.");
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeleteError("");
    if (!deletePassword) {
      setDeleteError("Enter your current password to confirm account deletion.");
      return;
    }
    setDeletingAccount(true);
    try {
      await deleteMyAccount(deletePassword);
      setDeleteModalOpen(false);
      await logout("/");
    } catch (err) {
      setDeleteError(err?.response?.data?.message || err.message || "Account deletion failed.");
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifySending(true);
    setVerifyNotice("");
    try {
      const res = await resendVerification();
      setVerifyNotice(res?.message || "Verification email sent. Check your inbox.");
    } catch (err) {
      setVerifyNotice(err?.response?.data?.message || err.message || "Could not send verification email.");
    } finally {
      setVerifySending(false);
    }
  };

  const navItems = [
    { label: "Home", icon: Home, to: "/" },
    { label: "Overview", icon: LayoutGrid, active: true },
    { label: "My Bookings", icon: Calendar, to: "/my-bookings" },
    { label: "Cars Fleet Catalog", icon: Car, to: "/cars" },
    { label: "Reserve Vehicle", icon: CreditCard, to: "/booking" },
    { label: "Support", icon: LifeBuoy, to: "/contact" },
  ];

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-[#111315] flex flex-col lg:flex-row">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#e5e7eb] p-5 flex flex-col justify-between shrink-0">
        <div className="space-y-6">
          <div className="px-1">
            <Link
              to="/"
              className="text-xl font-extrabold tracking-tight text-[#111315]"
            >
              AutoSphere
            </Link>
          </div>

          <div className="bg-[#f8f9fa] border border-[#e5e7eb] rounded-2xl p-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#dce6f7] text-[#1e3a8a] flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#111315] truncate">
                {user?.name || "Driver"}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#b58918]">
                {isAdmin ? "ADMINISTRATOR" : "REGISTERED DRIVER"}
              </p>
            </div>
          </div>

          <nav aria-label="Dashboard navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              if (item.active) {
                return (
                  <div
                    key={item.label}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-[#141414] text-white"
                  >
                    <Icon className="w-4 h-4 shrink-0 text-[#d4961a]" />
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#111315] transition"
                >
                  <Icon className="w-4 h-4 shrink-0 text-[#b58918]" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="pt-8 space-y-2.5">
          <Link
            to="/booking"
            className="w-full inline-flex items-center justify-center gap-1.5 bg-[#b58918] hover:bg-[#9c7412] text-white text-xs sm:text-sm font-bold py-2.5 px-4 rounded-xl transition shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Book New Vehicle</span>
          </Link>

          <Link
            to="/faq"
            className="w-full inline-flex items-center justify-center gap-1.5 bg-[#141414] hover:bg-[#262626] text-white text-xs sm:text-sm font-semibold py-2.5 px-4 rounded-xl transition"
          >
            <HelpCircle className="w-4 h-4 text-[#d4961a]" />
            <span>Help & FAQs</span>
          </Link>

          {isAdmin && (
            <Link
              to="/admin"
              className="w-full inline-flex items-center justify-center gap-1.5 bg-[#111315] hover:bg-[#b58918] text-white text-xs sm:text-sm font-semibold py-2.5 px-4 rounded-xl transition"
            >
              <Shield className="w-4 h-4 text-[#d4961a]" />
              <span>Admin Console</span>
            </Link>
          )}

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-1.5 bg-[#ef4444] hover:bg-[#dc2626] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold py-2.5 px-4 rounded-xl transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? "Signing out..." : "Logout"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* Top Greeting & Time */}
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111315]">
                Welcome back, {user?.name || "Driver"}
              </h1>
              <p className="text-sm text-[#4b5563] mt-0.5">
                {user?.email ? `${user.email} · ` : ""}Live reservation metrics and trip history.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <button
                type="button"
                onClick={retryLoad}
                disabled={loadingData}
                aria-label="Refresh reservations"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#e5e7eb] hover:bg-gray-50 text-xs font-bold text-[#111315] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
              <div className="text-right">
                <p className="text-[11px] font-medium text-[#4b5563] leading-tight">
                  Local Time
                </p>
                <p className="text-xs sm:text-sm font-extrabold text-[#111315] tabular-nums">
                  {formatCurrentLocalTime(now)}
                </p>
              </div>
            </div>
          </header>

          {user && !user.emailVerified && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  Email Verification Pending
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Please verify <span className="font-semibold">{user.email}</span> using the link sent to your inbox.
                  {verifyNotice ? ` ${verifyNotice}` : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={verifySending}
                onClick={handleResendVerification}
                className="shrink-0 bg-[#b58918] hover:bg-[#9c7412] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
              >
                {verifySending ? "Sending..." : "Resend Verification Email"}
              </button>
            </div>
          )}

          {loadError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-red-700">
              <span className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{loadError}</span>
              </span>
              <button
                type="button"
                onClick={retryLoad}
                className="px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* 4 Live Metric Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white rounded-2xl border border-[#e5e7eb] p-5 shadow-2xs flex items-center justify-between">
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4b5563]">
                  Confirmed / Active
                </p>
                <p className="text-3xl font-extrabold text-[#111315]">
                  {loadingData ? "—" : stats.confirmedOrActiveFormatted}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#e5e7eb] p-5 shadow-2xs flex items-center justify-between">
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4b5563]">
                  Pending Holds
                </p>
                <p className="text-3xl font-extrabold text-[#111315]">
                  {loadingData ? "—" : stats.pendingHoldFormatted}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#e5e7eb] p-5 shadow-2xs flex items-center justify-between">
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4b5563]">
                  Completed Trips
                </p>
                <p className="text-3xl font-extrabold text-[#111315]">
                  {loadingData ? "—" : stats.completedFormatted}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Car className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-[#111315] text-white rounded-2xl border border-[#1f2428] p-5 shadow-2xs flex items-center justify-between">
              <div className="space-y-2">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-300">
                  Net Spend (INR)
                </p>
                <p className="text-2xl font-extrabold text-white">
                  {loadingData ? "—" : formatINR(stats.totalNetSpendInr)}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#b58918]/20 text-[#e5b33b] flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
            </div>
          </section>

          {/* Middle Split: Live Upcoming / Active Bookings + Honest Verification Card */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 bg-white rounded-3xl border border-[#e5e7eb] p-6 sm:p-8 shadow-2xs flex flex-col justify-center">
              {loadingData ? (
                <div className="space-y-3">
                  <div className="h-6 w-48 bg-gray-100 rounded animate-pulse" />
                  <div className="h-24 bg-gray-100 rounded-2xl animate-pulse" />
                  <div className="h-24 bg-gray-100 rounded-2xl animate-pulse" />
                </div>
              ) : activeQueue.length === 0 ? (
                <div className="py-6 text-center flex flex-col items-center justify-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#fdfaf0] border border-[#b58918]/25 text-[#b58918] flex items-center justify-center mb-4">
                    <Car className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#111315]">
                    No Active or Upcoming Rentals
                  </h2>
                  <p className="mt-2 max-w-md text-xs sm:text-sm text-[#4b5563] leading-relaxed">
                    You do not have any Pending holds, Confirmed reservations, or ongoing trips right now.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      to="/cars"
                      className="inline-flex items-center gap-1.5 bg-[#b58918] hover:bg-[#9c7412] text-white text-xs sm:text-sm font-bold px-5 py-2.5 rounded-xl transition shadow-xs"
                    >
                      <span>Browse Fleet</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                    <Link
                      to="/my-bookings"
                      className="inline-flex items-center gap-1.5 bg-[#111315] hover:bg-[#23272b] text-white text-xs sm:text-sm font-bold px-5 py-2.5 rounded-xl transition"
                    >
                      <span>View All Bookings</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-extrabold text-[#111315]">
                      Active &amp; Upcoming Reservations ({activeQueue.length})
                    </h2>
                    <Link
                      to="/my-bookings"
                      className="text-xs font-bold text-[#b58918] hover:underline"
                    >
                      Manage Bookings →
                    </Link>
                  </div>

                  <div className="space-y-3">
                    {activeQueue.slice(0, 4).map((booking) => {
                      const v = booking.vehicle || {};
                      const inv = invoiceByBookingId.get(String(booking._id));
                      return (
                        <div
                          key={booking._id}
                          className="rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            {v.image && (
                              <img
                                src={resolveMediaUrl(v.image)}
                                alt={v.name || "Reserved vehicle"}
                                className="w-16 h-12 rounded-xl object-cover bg-gray-900 shrink-0"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-mono font-extrabold text-[#b58918]">
                                  #{String(booking._id).slice(-6).toUpperCase()}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                    BOOKING_STATUS_BADGE[booking.status] || "bg-gray-100 text-gray-800 border-gray-200"
                                  }`}
                                >
                                  {booking.status}
                                </span>
                              </div>
                              <p className="text-sm font-extrabold text-[#111315] truncate">
                                {v.name || "Vehicle"}
                              </p>
                              <p className="text-xs text-[#4b5563] tabular-nums">
                                {booking.pickupLocation} · {formatUTCDate(booking.pickupDate)} →{" "}
                                {formatUTCDate(booking.returnDate)} ({booking.totalDays}d UTC)
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 tabular-nums">
                            <span className="text-sm font-extrabold text-[#111315]">
                              {formatINR(booking.totalPrice)}
                            </span>
                            {booking.status === "Pending" ? (
                              <Link
                                to="/my-bookings"
                                className="inline-flex items-center gap-1 text-xs font-bold bg-[#b58918] hover:bg-[#9c7412] text-white px-3 py-1.5 rounded-lg transition"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>Pay Now</span>
                              </Link>
                            ) : inv?._id ? (
                              <Link
                                to={`/invoices/${inv._id}`}
                                className="inline-flex items-center gap-1 text-xs font-bold bg-[#111315] hover:bg-[#b58918] text-white px-3 py-1.5 rounded-lg transition"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Receipt</span>
                              </Link>
                            ) : (
                              <Link
                                to="/my-bookings"
                                className="inline-flex items-center gap-1 text-xs font-bold bg-[#111315] hover:bg-[#b58918] text-white px-3 py-1.5 rounded-lg transition"
                              >
                                <span>Details</span>
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right 5 Cols: Account & License Status */}
            <div className="lg:col-span-5 rounded-3xl border border-[#2d333b] bg-[#141619] text-white p-6 sm:p-8 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
                    {user?.emailVerified ? (
                      <ShieldCheck className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <Lock className="w-5 h-5 text-[#e5b33b]" />
                    )}
                  </div>
                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full ${
                      user?.emailVerified
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    {user?.emailVerified ? "Email Verified" : "Verification Needed"}
                  </span>
                </div>

                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-white">
                    Driver Account &amp; Handover Readiness
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-gray-300 leading-relaxed">
                    Please carry an original driving license (21+ with 1+ year validity) and government photo ID matching your booking at pickup.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-2 text-xs text-gray-300">
                <div className="flex justify-between gap-2">
                  <span>Account Email:</span>
                  <span className="font-semibold text-white truncate">{user?.email || "—"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Phone:</span>
                  <span className="font-semibold text-white">{user?.phone || "—"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Digital KYC Vault:</span>
                  <span className="font-semibold text-[#e5b33b]">In-person at pickup (Phase 7 KYC pending)</span>
                </div>
              </div>
            </div>
          </section>

          {/* Past Rental History */}
          <section className="bg-white rounded-3xl border border-[#e5e7eb] p-6 sm:p-8 shadow-2xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#111315]">
                Past &amp; Cancelled Trips ({historyItems.length})
              </h2>
              <Link
                to="/cars"
                className="text-xs font-bold text-[#b58918] hover:underline"
              >
                Book Another Trip →
              </Link>
            </div>

            {loadingData ? (
              <div className="h-28 bg-gray-100 rounded-2xl animate-pulse" />
            ) : historyItems.length === 0 ? (
              <div className="py-10 text-center flex flex-col items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-[#b58918] mb-2.5" />
                <p className="text-xs sm:text-sm text-[#4b5563]">
                  Completed and cancelled reservation records will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm min-w-[640px]">
                  <thead className="border-b border-[#e5e7eb] text-[11px] font-bold uppercase tracking-wider text-[#4b5563]">
                    <tr>
                      <th className="pb-3 pr-3">Dates (UTC)</th>
                      <th className="pb-3 pr-3">Vehicle</th>
                      <th className="pb-3 pr-3">Pickup Hub</th>
                      <th className="pb-3 pr-3">Status</th>
                      <th className="pb-3 pr-3">Amount</th>
                      <th className="pb-3">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f4f6]">
                    {historyItems.map((row) => {
                      const inv = invoiceByBookingId.get(String(row._id));
                      return (
                        <tr key={row._id}>
                          <td className="py-3.5 pr-3 text-[#4b5563] tabular-nums">
                            {formatUTCDate(row.pickupDate)} → {formatUTCDate(row.returnDate)}
                          </td>
                          <td className="py-3.5 pr-3 font-bold text-[#111315]">
                            {row.vehicle?.name || "Vehicle"}
                          </td>
                          <td className="py-3.5 pr-3 text-[#4b5563]">{row.pickupLocation}</td>
                          <td className="py-3.5 pr-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                BOOKING_STATUS_BADGE[row.status] || "bg-gray-100 text-gray-800 border-gray-200"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3.5 pr-3 font-extrabold text-[#111315] tabular-nums">
                            {formatINR(row.totalPrice)}
                          </td>
                          <td className="py-3.5">
                            {inv?._id ? (
                              <Link
                                to={`/invoices/${inv._id}`}
                                className="text-xs font-bold text-[#b58918] hover:underline"
                              >
                                {inv.invoiceNumber || "View Invoice"}
                              </Link>
                            ) : (
                              <span className="text-xs text-[#6b7280]">
                                {formatLocalDateTime(row.updatedAt)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {/* Security Deposits & Return Settlements */}
          {(() => {
            const depositBookings = bookings.filter(
              (b) =>
                (b.priceBreakdown?.securityDeposit ?? 0) > 0 &&
                (b.paymentStatus === "Paid" ||
                  b.depositStatus !== "Uncollected" ||
                  Boolean(b.settlement))
            );
            if (depositBookings.length === 0) return null;
            return (
              <section className="bg-white rounded-2xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#b58918]">
                      Deposit Custody & Post-Trip Ledger
                    </p>
                    <h2 className="text-lg font-extrabold text-[#111315]">
                      Security Deposits & Return Settlements
                    </h2>
                  </div>
                </div>
                <div className="space-y-3">
                  {depositBookings.map((b) => {
                    const s = b.settlement;
                    const held = b.priceBreakdown?.securityDeposit ?? 0;
                    const hasPendingDue =
                      s && s.settlementPaymentStatus === "Pending" && s.totalPendingCharges > 0;
                    const hasPickupBalance =
                      b.balancePaymentStatus === "DueAtPickup" &&
                      (b.priceBreakdown?.remainingRentalBalanceInr || 0) > 0;
                    return (
                      <div
                        key={b._id}
                        className="rounded-xl border border-[#e5e7eb] bg-[#fafafa] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-extrabold text-[#111315]">
                              {b.vehicle?.name || "Reservation"} · #{String(b._id).slice(-6).toUpperCase()}
                            </p>
                            <p className="text-xs text-[#4b5563]">
                              Deposit Held: <span className="font-bold text-[#111315]">{formatINR(held)}</span> · Status:{" "}
                              <span className="font-bold text-[#111315]">{b.depositStatus}</span>
                              {hasPickupBalance
                                ? ` · Pickup Balance Due: ${formatINR(b.priceBreakdown.remainingRentalBalanceInr)}`
                                : ""}
                              {s?.depositRefundStatus && s.depositRefundStatus !== "None"
                                ? ` · Refund: ${s.depositRefundStatus} (${formatINR(s.depositRefunded || 0)})`
                                : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {hasPickupBalance && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPayingBalanceId((prev) => (prev === b._id ? null : b._id))
                                }
                                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                              >
                                {payingBalanceId === b._id
                                  ? "Hide Balance"
                                  : `Pay Pickup Balance (${formatINR(b.priceBreakdown.remainingRentalBalanceInr)})`}
                              </button>
                            )}
                            {hasPendingDue && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPayingSettlementId((prev) => (prev === b._id ? null : b._id))
                                }
                                className="px-3.5 py-2 rounded-xl bg-[#b58918] hover:bg-[#9c7412] text-white text-xs font-extrabold cursor-pointer"
                              >
                                {payingSettlementId === b._id
                                  ? "Hide Payment"
                                  : `Pay Pending Due (${formatINR(s.totalPendingCharges)})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {s && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs bg-white rounded-lg border border-gray-200 p-3">
                            <div>
                              <span className="text-[#6b7280]">Distance:</span>{" "}
                              <span className="font-bold text-[#111315]">
                                {s.actualDistanceKm} / {s.allowedDistanceKm} km
                              </span>
                              {s.extraKm > 0 && (
                                <p className="text-amber-700 font-semibold">
                                  +{s.extraKm} extra km ({formatINR(s.extraKmFee)})
                                </p>
                              )}
                            </div>
                            <div>
                              <span className="text-[#6b7280]">FASTag/Tolls & Fuel:</span>{" "}
                              <span className="font-bold text-[#111315]">
                                {formatINR((s.tollOrFineFee || 0) + (s.fuelFee || 0))}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6b7280]">Late & Damage:</span>{" "}
                              <span className="font-bold text-[#111315]">
                                {formatINR((s.lateFee || 0) + (s.damageFee || 0))}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6b7280]">Inspection:</span>{" "}
                              <span
                                className={`font-bold ${
                                  s.inspectionPassed ? "text-emerald-700" : "text-amber-700"
                                }`}
                              >
                                {s.inspectionPassed ? "Passed" : "Pending"}
                              </span>
                              {hasPendingDue && s.dueDeadlineAt && (
                                <p className="text-[11px] text-red-700 font-semibold">
                                  Pay by {formatUTCDate(s.dueDeadlineAt)} (else auto-deducted)
                                </p>
                              )}
                              {s.settlementPaymentStatus === "DeductedFromDeposit" && (
                                <p className="text-[11px] text-[#4b5563]">
                                  Deducted {formatINR(s.depositDeducted || 0)} from deposit
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {s?.damageItems?.length > 0 && (
                          <div className="rounded-lg border border-red-200 bg-red-50/50 p-3 space-y-1.5 text-xs">
                            <p className="font-extrabold text-red-800 text-[11px] uppercase tracking-wider">
                              QC Damage Breakdown
                            </p>
                            {s.damageItems.map((d, idx) => (
                              <div key={`${d.label}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[#111315]">
                                  <strong>{d.label}:</strong> {d.reason}
                                </span>
                                <span className="flex items-center gap-2">
                                  <strong className="text-red-700">{formatINR(d.repairCostInr)}</strong>
                                  {d.afterUrl && (
                                    <a
                                      href={resolveMediaUrl(d.afterUrl)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[#b58918] font-bold hover:underline"
                                    >
                                      Photo
                                    </a>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {payingBalanceId === b._id && hasPickupBalance && (
                          <PaymentStep
                            booking={b}
                            purpose="pickup_balance"
                            onPaymentSuccess={() => {
                              setPayingBalanceId(null);
                              retryLoad();
                            }}
                          />
                        )}

                        {payingSettlementId === b._id && hasPendingDue && (
                          <PaymentStep
                            booking={b}
                            purpose="settlement_due"
                            onPaymentSuccess={() => {
                              setPayingSettlementId(null);
                              retryLoad();
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* Real-Spend Loyalty Tier (Computed Server-Side) */}
          {loyalty && (
            <section className="bg-white rounded-2xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#b58918]">
                    AutoSphere Loyalty Tier (Verified Spend)
                  </p>
                  <h2 className="text-lg font-extrabold text-[#111315]">
                    {loyalty.tier} Tier · {loyalty.discountPercent}% Member Benefit
                  </h2>
                  <p className="text-xs text-[#4b5563]">
                    Lifetime net spend: <span className="font-bold text-[#111315]">{formatINR(loyalty.lifetimeSpendInr)}</span> across{' '}
                    <span className="font-bold text-[#111315]">{loyalty.completedTrips}</span> completed trip(s).
                  </p>
                </div>
                <div className="text-xs text-[#4b5563] sm:text-right">
                  {loyalty.nextTier ? (
                    <p>
                      <span className="font-bold text-[#111315]">{formatINR(loyalty.remainingForNextTierInr)}</span> away from{' '}
                      <span className="font-bold text-[#b58918]">{loyalty.nextTier}</span>
                    </p>
                  ) : (
                    <p className="font-bold text-emerald-700">Highest loyalty tier unlocked</p>
                  )}
                </div>
              </div>

              {loyaltyCards.length > 0 && (
                <div className="border-t border-[#f3f4f6] pt-4 space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#111315]">
                    My Loyalty Cards & Eligible Rewards ({loyaltyCards.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {loyaltyCards.map((card) => (
                      <div
                        key={card._id}
                        className="rounded-xl border border-[#e5e7eb] bg-[#fafafa] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-extrabold text-[#111315] bg-white border border-gray-200 px-2 py-0.5 rounded-md">
                              {card.code}
                            </span>
                            <span className="text-[11px] font-bold text-[#b58918]">
                              {card.isPersonal ? 'Personal Card' : `${card.minTier}+`}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-[#111315] truncate">{card.title}</p>
                          <p className="text-[11px] text-[#4b5563]">
                            {card.rewardType === 'percent'
                              ? `${card.value}% off (max ${formatINR(card.maxDiscountInr || 0)})`
                              : card.rewardType === 'flat'
                                ? `${formatINR(card.value)} flat off`
                                : `Free ${card.freeAddonId} add-on`}
                            {card.minDays > 1 ? ` · Min ${card.minDays}d` : ''}
                            {card.minSpendInr > 0 ? ` · Min ${formatINR(card.minSpendInr)}` : ''}
                            {` · ${card.remainingUsesForUser} left`}
                          </p>
                        </div>
                        {card.eligibleByTier ? (
                          <Link
                            to={`/booking?promo=${encodeURIComponent(card.code)}`}
                            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-[#b58918] text-white text-[11px] font-bold transition"
                          >
                            Apply
                          </Link>
                        ) : (
                          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-gray-200 text-gray-600 text-[11px] font-bold">
                            Needs {card.minTier}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Encrypted KYC Verification & DPDP Data Rights */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Encrypted KYC Upload & Status */}
            <div className="bg-white rounded-2xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-[#111315] flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-[#b58918]" />
                  <span>Driver KYC Vault</span>
                </h2>
                <p className="text-xs text-[#4b5563] mt-0.5">
                  Documents are stripped of EXIF metadata, encrypted with AES-256-GCM, and auto-purged after retention.
                </p>
              </div>

              {kycError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-semibold">
                  {kycError}
                </div>
              )}
              {kycFeedback && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-semibold">
                  {kycFeedback}
                </div>
              )}

              <form onSubmit={handleKycSubmit} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#374151] mb-1">Document Type</label>
                    <select
                      value={kycType}
                      onChange={(e) => setKycType(e.target.value)}
                      className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 bg-white text-[#111315] font-semibold"
                    >
                      <option value="driving_license">Driving License</option>
                      <option value="govt_id">Government Photo ID</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#374151] mb-1">Document Number</label>
                    <input
                      type="text"
                      value={kycNumber}
                      onChange={(e) => setKycNumber(e.target.value)}
                      placeholder="PB10 20200012345"
                      className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#374151] mb-1">Issuing Authority</label>
                    <input
                      type="text"
                      value={kycAuthority}
                      onChange={(e) => setKycAuthority(e.target.value)}
                      placeholder="RTO Ludhiana"
                      className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#374151] mb-1">Expiry Date</label>
                    <input
                      type="date"
                      value={kycExpiry}
                      onChange={(e) => setKycExpiry(e.target.value)}
                      className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-[#111315]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#374151] mb-1">
                    Document Image (JPG, PNG, or WebP, max 5MB)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setKycFile(e.target.files?.[0] || null)}
                    className="w-full rounded-xl border border-dashed border-[#d1d5db] px-3 py-2 text-xs text-[#4b5563]"
                  />
                </div>

                <label className="flex items-start gap-2 text-[11px] text-[#4b5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={kycConsent}
                    onChange={(e) => setKycConsent(e.target.checked)}
                    className="mt-0.5 accent-[#b58918]"
                  />
                  <span>
                    I consent to encrypted verification of this ID for self-drive eligibility under AutoSphere Privacy Policy.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={kycSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111315] hover:bg-[#b58918] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{kycSubmitting ? "Encrypting & Uploading..." : "Submit KYC Document"}</span>
                </button>
              </form>

              {kycDocs.length > 0 && (
                <div className="pt-3 border-t border-[#e5e7eb] space-y-2">
                  <p className="text-xs font-extrabold text-[#111315]">Submitted Documents</p>
                  <div className="space-y-2">
                    {kycDocs.map((doc) => (
                      <div
                        key={doc._id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#f9fafb] border border-[#e5e7eb] px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#111315]">
                            {doc.documentType === "driving_license" ? "Driving License" : "Govt Photo ID"} ({doc.documentNumberMasked})
                          </p>
                          <p className="text-[11px] text-[#4b5563]">
                            Expires {formatUTCDate(doc.expiryDate)}
                            {doc.rejectionReason ? ` · ${doc.rejectionReason}` : ""}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            doc.status === "Verified"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : doc.status === "Rejected"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {doc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* DPDP Act 2023 Data Rights */}
            <div className="bg-white rounded-2xl border border-[#e5e7eb] p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <h2 className="text-lg font-extrabold text-[#111315] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#b58918]" />
                  <span>Privacy &amp; Data Rights (DPDP Act 2023)</span>
                </h2>
                <p className="text-xs text-[#4b5563] leading-relaxed">
                  Download a portable JSON copy of your profile, consent timestamps, booking history, payments, and masked KYC records, or request account erasure when you have no active trips.
                </p>
                <p className="text-[11px] text-[#6b7280] leading-relaxed">
                  Note: Statutory tax invoices and completed financial ledgers are retained in anonymized form as required under Indian tax &amp; accounting rules.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleExportData}
                  disabled={exportingData}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111315] hover:bg-[#262626] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#f5d061]" />
                  <span>{exportingData ? "Preparing Export..." : "Export My Data (JSON)"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteError("");
                    setDeletePassword("");
                    setDeleteModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-600 hover:text-white text-red-700 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete My Account</span>
                </button>
              </div>
            </div>
          </section>

          {deleteModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl border border-[#e5e7eb] max-w-md w-full p-6 space-y-4 shadow-xl">
                <h3 className="text-lg font-extrabold text-[#111315]">Confirm Account Deletion</h3>
                <p className="text-xs text-[#4b5563] leading-relaxed">
                  This anonymizes your personal profile, revokes all active sessions, and purges encrypted KYC documents. Active or pending bookings must be completed or cancelled first.
                </p>
                {deleteError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-semibold">
                    {deleteError}
                  </div>
                )}
                <form onSubmit={handleDeleteAccount} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#374151] mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-[#d1d5db] px-3 py-2 text-sm text-[#111315]"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setDeleteModalOpen(false)}
                      className="px-4 py-2 rounded-xl border border-[#e5e7eb] text-xs font-bold text-[#374151] hover:bg-[#f9fafb]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={deletingAccount}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {deletingAccount ? "Deleting..." : "Confirm Deletion"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 border-t border-[#e5e7eb] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#4b5563]">
          <p>© 2026 AutoSphere Mobility. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/terms" className="hover:text-[#111315] transition">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-[#111315] transition">
              Privacy Policy
            </Link>
            <Link to="/refund-policy" className="hover:text-[#111315] transition">
              Cancellations
            </Link>
            <Link to="/rental-agreement" className="hover:text-[#111315] transition">
              Rental Agreement
            </Link>
            <Link to="/accessibility" className="hover:text-[#111315] transition">
              Accessibility
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
