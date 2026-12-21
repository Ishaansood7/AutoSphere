import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ProtectedRoute from "./components/ProtectedRoute";
import PageMetadata from "./components/PageMetadata";
import OfflineBanner from "./components/OfflineBanner";
import CookieBanner from "./components/CookieBanner";
import Home from "./pages/Home";
import Cars from "./pages/Cars";
import Booking from "./pages/Booking";
import Contact from "./pages/Contact";
import About from "./pages/About";
import FAQ from "./pages/FAQ";
import Legal from "./pages/Legal";
import Dashboard from "./pages/Dashboard";
import MyBookings from "./pages/MyBookings";
import Invoice from "./pages/Invoice";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import VerifyEmail from "./pages/VerifyEmail";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminOverview from "./pages/admin/Overview";
import AdminFleet from "./pages/admin/Fleet";
import AdminBookings from "./pages/admin/Bookings";
import AdminUsers from "./pages/admin/Users";
import AdminMessages from "./pages/admin/Messages";
import AdminPayments from "./pages/admin/Payments";
import AdminAuditLogs from "./pages/admin/AuditLogs";
import AdminKyc from "./pages/admin/Kyc";
import AdminHubs from "./pages/admin/Hubs";
import AdminLoyalty from "./pages/admin/Loyalty";
import AdminPricing from "./pages/admin/Pricing";
import NotFound from "./pages/NotFound";

const CHROME_HIDDEN_PREFIXES = [
  "/dashboard",
  "/admin",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
];

function AppShell() {
  const { pathname } = useLocation();
  const normalizedPath = pathname.toLowerCase();
  const hideChrome = CHROME_HIDDEN_PREFIXES.some(
    (prefix) =>
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
  );

  return (
    <div className="min-h-screen flex flex-col">
      <PageMetadata />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-[#111315] focus:text-white focus:px-4 focus:py-2 focus:rounded-xl focus:text-xs focus:font-bold"
      >
        Skip to main content
      </a>
      {!hideChrome && <Navbar />}

      <div id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cars" element={<Cars />} />
          <Route path="/booking" element={<Booking />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/about" element={<About />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/terms" element={<Legal docKey="terms" />} />
          <Route path="/privacy" element={<Legal docKey="privacy" />} />
          <Route path="/refund-policy" element={<Legal docKey="refund-policy" />} />
          <Route path="/rental-agreement" element={<Legal docKey="rental-agreement" />} />
          <Route path="/accessibility" element={<Legal docKey="accessibility" />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-bookings"
            element={
              <ProtectedRoute>
                <MyBookings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/invoices/:id"
            element={
              <ProtectedRoute>
                <Invoice />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={["admin"]}>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminOverview />} />
            <Route path="fleet" element={<AdminFleet />} />
            <Route path="hubs" element={<AdminHubs />} />
            <Route path="loyalty" element={<AdminLoyalty />} />
            <Route path="pricing" element={<AdminPricing />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="messages" element={<AdminMessages />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="audit-logs" element={<AdminAuditLogs />} />
            <Route path="kyc" element={<AdminKyc />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>

      {!hideChrome && <Footer />}
      <CookieBanner />
      <OfflineBanner />
    </div>
  );
}

export default function App() {
  return <AppShell />;
}
