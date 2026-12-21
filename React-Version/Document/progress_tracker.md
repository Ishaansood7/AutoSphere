# AutoSphere — Project Progress Log

This file records what the code actually does today. It was corrected on 2026-12-12 because earlier versions claimed work that was not done.

`implementation_plan.md` is the source of truth for scope and order. This file only reports status.

---

## 1. What works now

### Backend (`Backend/`, Express 5 + Mongoose)

- **Server:** starts on `PORT` (default `5000`). Database comes from `MONGO_URI`, so local Docker Mongo and MongoDB Atlas both work. CORS enforces an explicit `CLIENT_ORIGIN` allowlist with `credentials: true`.
- **Startup checks:** `config/validateEnv.js` stops boot if `MONGO_URI` is missing, `JWT_SECRET` (or `JWT_REFRESH_SECRET`) is missing/shorter than 32 characters, `CLIENT_ORIGIN` is missing in production, or a non-test Razorpay key is set while `RAZORPAY_MODE=test`.
- **Database & seed:** `docker-compose.yml` provides local Mongo 7; `npm run seed` (`scripts/bootstrap.js`) syncs the verified admin and demo vehicles + Phase 2 metadata.
- **Auth & sessions (Phase 1):** `register`, `login`, `refresh`, `logout`, `me`, `forgot-password`, `reset-password`, `verify-email`, `resend-verification` with memory access JWT + `httpOnly` refresh cookie, CSRF checks, `tokenVersion` revocation, 5-failure lockout, and Nodemailer SMTP / dev fallback.
- **Vehicles & bookings (Phase 2):** Extended `Vehicle` & `Booking` models, unified vehicle search/pagination/availability, atomic double-booking guard + `Idempotency-Key`, server-authoritative INR `pricingService`, `Pending → Confirmed → Active → Completed / Cancelled` state machine, 24h confirmed cancellation cutoff, IDOR-free routes (`/me`, `/:id`), and unpaid hold expiry job.
- **Payments & invoices (Phase 3 — Razorpay test mode):**
  - Deleted the unauthenticated simulated `POST /api/payments/charge` endpoint (`404`).
  - `Payment`, `Invoice`, and `Counter` models track Razorpay test-mode orders in integer paise (`amountPaise`), `rawEventIds`, `statusHistory`, refunds, and atomic sequential invoices (`AS-INV-YYYY-NNNNNN`).
  - `POST /api/payments/order` derives amount strictly from the booking snapshot, rejects client `amount`/`status` tampering, enforces ownership and `Idempotency-Key`, and fails cleanly (`503`) if Razorpay test keys are unset.
  - `POST /api/payments/verify` verifies HMAC-SHA256 signatures and cross-checks payment state before confirming the booking and issuing an invoice.
  - `POST /api/payments/webhook` preserves the raw body (`express.raw`) before JSON parsing, verifies `X-Razorpay-Signature`, deduplicates `rawEventIds`, and enforces monotonic out-of-order safety.
  - `POST /api/payments/:id/refund` (admin only), `GET /api/payments/me`, and `GET /api/payments/:id/invoice` (JSON or downloadable HTML).
- **Contact:** `POST /api/contact` public; `GET /api/contact` & `PATCH /api/contact/:id` admin only (triage status, notes, handler audit).
- **Admin operations & media (Phase 4):**
  - `GET /api/admin/stats`, `GET /api/admin/bookings`, `GET /api/admin/users`, `PATCH /api/admin/users/:id` (with self-modification block & `tokenVersion` session revocation), `GET /api/admin/payments` (with ledger reconciliation summary), and `GET /api/admin/audit-logs`.
  - Immutable `AuditLog` model + recursive secret redaction (`services/auditService.js`) wired across vehicle CRUD, admin booking status/cancel transitions, user activation/role updates, contact triage, payment refunds, and media uploads.
  - Sanitized image storage (`MediaAsset` + `services/storageService.js` + `routes/uploadRoutes.js`): validates magic bytes (`JPEG`/`PNG`/`WebP`), enforces 5 MB limit, strips EXIF/XMP/IPTC/COM/`tEXt` metadata, stores UUID keys in MongoDB, and serves via `/api/uploads/fleet/:key` and HMAC-SHA256 signed `/api/uploads/:key?exp=&sig=`.
- **Errors & Security Hardening (Phase 5):**
  - `helmet` security headers (CSP with Razorpay & Google Fonts directives, production HSTS, `Referrer-Policy`, disabled `X-Powered-By`), CORS allowlist blocking wildcards (`validateEnv.js`), and `GET /api/health` readiness endpoint.
  - Central Zod schema validation (`Backend/validators/*.js` + `middleware/validateMiddleware.js`) across every route with strict rejection of unknown/tampered money/role/status fields.
  - Express-5-safe NoSQL operator & prototype-pollution guard (`middleware/sanitizeMiddleware.js`), script/URI text scrubbing, global & endpoint rate limits with `Retry-After` and `RateLimit-*` headers, `X-Request-Id` correlation + redacted JSON logging (`services/logger.js`), central 404/error contract (`middleware/errorMiddleware.js`), and Contact honeypot spam protection.

### Frontend (`frontend/`, React 19 + Vite + Tailwind)

- **Auth & Routing (Phase 1):** `AuthContext`, `services/api.js` centralized Axios client, `ProtectedRoute`, Login, Signup, ForgotPassword, ResetPassword, VerifyEmail, Admin shell, and 404 page.
- **Booking, Checkout, My Bookings & Invoices (Phases 2–3):**
  - `Booking.jsx` displays live INR catalog, UTC date pickers, live server quotes & availability checks, login gate, idempotent `Pending` hold creation, and inline Razorpay test-mode `PaymentStep.jsx` (zero raw card inputs).
  - `MyBookings.jsx` (`/my-bookings`) provides status filters, inline Razorpay checkout for unpaid holds, invoice links, cancellation, and extension with live quotes.
  - `Invoice.jsx` (`/invoices/:id`) renders printable & HTML-downloadable GST invoices.
- **Admin Console (Phase 4):** `/admin` role-gated nested layout with `Overview.jsx` (real Mongo/INR metrics), `Fleet.jsx` (CRUD, sanitized image upload + URL preview, availability/status toggles, delete confirmation), `Bookings.jsx` (filter/search, inspect modal, active/completed/cancel transitions), `Users.jsx` (search, activate/deactivate, confirmed admin promote/demote), `Messages.jsx` (triage notes + `mailto:` reply), `Payments.jsx` (ledger, reconciliation summary, refund modal), and `AuditLogs.jsx` (filterable timeline with redacted before/after diff).
- **Security Hygiene, Product Truth & Compliance (Phases 5–7):** Zero `dangerouslySetInnerHTML` usages; off-screen honeypot + inline/rate-limit handling on `Contact.jsx`; `npm audit fix` resolved critical `cross-spawn` vulnerability (`0` remaining frontend vulnerabilities). Replaced all fake sample cards and mock fallback fleets across `Dashboard.jsx`, `Home.jsx`, `Cars.jsx`, `About.jsx`, and `FAQ.jsx` with live API state, retry actions, `formatINR` (`formatCurrency`) formatting, `ErrorBoundary.jsx`, `OfflineBanner.jsx`, `CookieBanner.jsx`, per-route SEO metadata (`PageMetadata.jsx`, `robots.txt`, `sitemap.xml`), `/terms`, `/privacy`, `/refund-policy`, `/rental-agreement`, and `/accessibility` policy pages, separate signup consent checkboxes, encrypted Driver KYC Vault + `/admin/kyc`, per-booking rental agreements, and DPDP data export/account deletion controls.

### Tests (`tests/` and `Backend/tests/`)

- `tests/test_api.py` (40) + `tests/test_auth.py` (11) + `tests/test_bookings.py` (9) + `tests/test_payments.py` (5) + `tests/test_admin.py` (6) + `tests/test_security.py` (5) = **76 HTTP integration tests** (`python -m pytest tests/ -v --base-url http://127.0.0.1:5000`).
- `Backend/tests/auth.test.js` (4) + `Backend/tests/bookingHold.test.js` (1) + `Backend/tests/payments.test.js` (3) + `Backend/tests/adminUploads.test.js` (6) + `Backend/tests/security.test.js` (7) = **21 Node tests** (`cd Backend && npm test`).
- Verified passing on 2026-12-12 alongside Playwright verification across `/admin`, `/contact`, `/dashboard` (desktop & `360px` mobile), `/terms`, `/privacy`, `/refund-policy`, `/rental-agreement`, and zero-overflow responsive checks (`360px`–`1440px`).

---

## 2. Known gaps (tracked in `implementation_plan.md`)

1. Razorpay is locked to test mode (`RAZORPAY_MODE=test`); live keys & merchant KYC wait for Phase 9 launch.
2. Legal counsel & CA sign-off on pre-launch entity/GSTIN placeholders and GST tax rate stay open in `.agent/decision.md` before commercial launch.
3. External ZAP DAST scan & CI pipeline wait for Phase 8/9 staging deploy.
4. `Document/design_style_guide.md` and `Document/decision_log.md` describe earlier intent; `.agent/decision.md` is the live decision register.

---

## 3. History

- **2026-12-12 (Phase 0):** Baseline stabilized — `validateEnv.js`, `docker-compose.yml`, idempotent `npm run seed`, fixed `conftest.py` and non-vacuous tests, admin-only `GET /api/contact`, deleted dead `Reservation` model.
- **2026-12-12 (Phase 1):** Real API auth end-to-end — memory access JWT + `httpOnly` refresh cookie (`ADR-014`), Nodemailer SMTP/dev fallback (`ADR-015`), login lockout/rate limits (`ADR-016`), `AuthContext`, `ProtectedRoute`, password reset, email verification.
- **2026-12-12 (Phase 2):** Server-authoritative booking correctness (`ADR-017`) — extended `Vehicle`/`Booking`, unified search/availability, atomic double-booking guard + 5-thread concurrency test, server INR pricing, state machine, 24h cancellation cutoff, hold expiry job, IDOR-free routes, rebuilt `Booking.jsx`, and `MyBookings.jsx`.
- **2026-12-12 (Phase 3):** Razorpay test-mode payments (`ADR-018`) — removed simulated `/charge`, built `Payment`, `Invoice`, `Counter`, order/verify/raw-webhook/refund APIs, `PaymentStep.jsx`, `Invoice.jsx`, and payment/webhook/refund test suites.
- **2026-12-12 (Phase 4):** Admin operations (`ADR-019`) — built `/admin` console (Overview, Fleet, Bookings, Users, Contact Inbox, Payments/Refunds, Audit Logs), `/api/admin/*` APIs, `PATCH /api/contact/:id`, redacted `AuditLog` tracking, magic-byte-verified EXIF-stripped image storage (`MediaAsset` + signed `/api/uploads/*`), and admin/upload test suites.
- **2026-12-12 (Phase 5):** Security hardening (`ADR-020`) — added `helmet` + CSP/HSTS, `zod` validation schemas across routes, Express-5-safe NoSQL/XSS sanitization, global/endpoint rate limiters with `Retry-After` headers, structured JSON logging with `X-Request-Id` & PII masking, `/api/health`, Contact honeypot, clean `npm audit` on frontend/prod backend, and security regression tests.
- **2026-12-12 (Phase 7):** Legal & compliance engineering readiness (`ADR-021`, `P7-01`–`P7-14`) — added `legalConfigService.js` + `GET /api/legal/config`, separate versioned `User.consents[]` capture on `Signup.jsx`, `CookieBanner.jsx` + Footer preferences trigger, DPDP `GET /api/auth/me/export` & password-verified `DELETE /api/auth/me` anonymization (`409` active-booking guard), AES-256-GCM encrypted `KycDocument` vault + retention purge job + `/api/kyc/*` + `/admin/kyc` audited review + `Dashboard.jsx` controls, per-booking `GET /api/bookings/:id/agreement` (JSON/HTML) + `MyBookings.jsx` link, and `/accessibility` + insurance/liability disclosures in `Legal.jsx`.
- **2026-12-12 (Phase 8):** Testing & CI (`ADR-022`, `P8-01`–`P8-07`) — added `Backend/tests/concurrency.test.js` (and fixed atomic webhook event deduplication via `findOneAndUpdate` `$addToSet` in `paymentController.js`), `Backend/tests/rbacMatrix.test.js`, `npm run test:coverage` (`67.13%` line coverage >= `60%` gate), `frontend/tests/utils.test.mjs`, `frontend/e2e/critical-paths.spec.js` (`@playwright/test`, `retries: 0`), and `.github/workflows/ci.yml`.
- **2026-12-12 (Phase 9):** Deployment & operations readiness (`ADR-023`, `P9-01`–`P9-10`) — added `Backend/Dockerfile`, `frontend/Dockerfile` + `nginx.conf` + `vercel.json`, bounded Mongoose connection pooling (`config/db.js`), graceful DB/HTTP shutdown & `TRUST_PROXY` (`server.js`), `observabilityService.js` metrics/alerting on `/api/health` & `500` errors, `.github/workflows/deploy.yml`, `Document/deployment_operations.md` runbooks/matrix/DNS guide, and `Backend/tests/phase9Ops.test.js`.
- **2026-12-12 (Phase 10):** Real-world edge cases (`§10.1`–`§10.5`) — hardened late payment capture on cancelled holds (`409 HOLD_EXPIRED_CONFLICT` + ops alert), added `POST /api/payments/:id/reconcile` (gateway timeout order reconciliation), added `409 VEHICLE_HAS_FUTURE_BOOKINGS` maintenance guard (`forceMaintenance` override), added `PATCH /api/admin/bookings/:id/settlement` (deposit/damage/late/fuel/toll itemization), added `GET /api/admin/bookings/:id/evidence-pack` (chargeback/dispute pack), and verified with `Backend/tests/phase10EdgeCases.test.js`.
- **2026-12-12 (Phase 11):** Post-launch growth (`ADR-024`) — added moderated `Review` APIs, real-spend `loyaltyService.js` + `Dashboard.jsx` tier card, `CorporateAccount` B2B onboarding, `Campaign` referral/discount validation, `BranchTransfer` fleet movement, `VehicleTelemetry` ingestion, PWA `manifest.webmanifest`, `offlineDrafts.js`, and `Backend/tests/phase11Growth.test.js`.
