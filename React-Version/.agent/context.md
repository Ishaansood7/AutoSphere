# AutoSphere — Codebase Context Map

> Orientation file for AI agents. Read this and `.agent/decision.md` before searching the repo.
> If you change routes, models, commands, or structure, update this file in the same change.
> Last verified against the code: **2026-12-12**.

---

## 1. What the product is

AutoSphere is a self-drive car rental web app: customers browse a fleet, pick dates, book, and pay; admins manage vehicles and bookings. Current code is a prototype: the marketing UI is real, the backend API is partially real, and auth/payments/dashboard are not yet wired end to end.

**Source of truth for work:** `implementation_plan.md`. Do not build Phase 11 features before the launch gate.

---

## 2. Stack

| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4 (`@tailwindcss/vite`) | JavaScript/JSX only, no TypeScript. Icons: `lucide-react`. HTTP: centralized `axios` instance (`services/api.js`) with in-memory access JWT + cookie refresh |
| Backend | Node.js, Express 5, Mongoose 9, MongoDB, Helmet, Zod, Multer, Nodemailer, Razorpay SDK | CommonJS (`require`), no transpiler |
| Auth | `jsonwebtoken` (15m access JWT in memory + 7d `httpOnly` refresh cookie, `tv` claim), `bcryptjs` (cost 12) | Middleware: `protect`, `authorize(...roles)`, `checkLoginLockout`, `createRateLimiter` |
| Tests | pytest + requests (`tests/test_api.py`–`test_phase7.py`), Node `node --test` (`Backend/tests/*.test.js`, `frontend/tests/*.test.mjs`), Playwright E2E (`frontend/e2e/critical-paths.spec.js`), GitHub Actions (`.github/workflows/ci.yml`) | Verified on 2026-12-12 (79 pytest + Backend coverage 67.13% lines + 5 frontend unit + 3 Playwright E2E) |
| Tooling | npm, nodemon, ESLint, Docker Compose (Mongo only) | No monorepo tool; backend and frontend install separately |

---

## 3. Directory map

```
.
├─ implementation_plan.md        # phased roadmap (read first)
├─ AGENTS.md                    # agent rules and reading order
├─ docker-compose.yml           # local MongoDB (mongo:7) for development
├─ .agent/
│  ├─ decision.md               # ADR log + open questions
│  ├─ context.md                # this file
│  └─ security-legal.md         # security baseline + compliance checklist
├─ Backend/
│  ├─ server.js                 # Express app, allowlisted CORS w/ credentials, routes, error middleware, DB start
│  ├─ config/                   # db.js (requires MONGO_URI), validateEnv.js (fail-fast)
│  ├─ models/                   # User, Vehicle, Booking, Contact, Payment, Invoice, Counter, AuditLog, MediaAsset, KycDocument, Review, CorporateAccount, Campaign, BranchTransfer, VehicleTelemetry, Hub, LoyaltyCard, LoyaltyRedemption
│  ├─ controllers/              # auth, vehicle, booking, contact, payment, admin, kyc, growth, hub
│  ├─ routes/                   # authRoutes, vehicleRoutes, bookingRoutes, contactRoutes, paymentRoutes, adminRoutes, uploadRoutes, kycRoutes, legalRoutes, growthRoutes, hubRoutes
│  ├─ services/                 # emailService, availabilityService, pricingService, holdExpiryService, razorpayService, invoiceService, auditService, storageService, kycService, legalConfigService, observabilityService, loyaltyService, logger
│  ├─ middleware/               # authMiddleware (protect/authorize), rateLimitMiddleware, requestIdMiddleware, sanitizeMiddleware, validateMiddleware, errorMiddleware
│  ├─ validators/               # common, authSchemas, vehicleSchemas, bookingSchemas, paymentSchemas, contactSchemas, adminSchemas, hubSchemas (Zod)
│  ├─ utils/                    # authTokens (JWT + hashed opaque tokens), cookies (CSRF + refresh cookie)
│  ├─ tests/                    # auth.test.js, bookingHold.test.js, concurrency.test.js, payments.test.js, adminUploads.test.js, security.test.js, rbacMatrix.test.js, phase7Compliance.test.js, phase9Ops.test.js, phase10EdgeCases.test.js, phase11Growth.test.js
│  ├─ scripts/bootstrap.js      # npm run seed: admin sync + demo vehicles when empty
│  └─ .env.example              # committed template; .env is gitignored
├─ frontend/
│  ├─ src/
│  │  ├─ App.jsx                # routes, skip link, PageMetadata, OfflineBanner, ProtectedRoute guards
│  │  ├─ main.jsx               # ErrorBoundary + BrowserRouter + AuthProvider root
│  │  ├─ context/               # AuthContext (memory token + /refresh + /me hydration + logout)
│  │  ├─ pages/                 # Home, Cars, Booking, MyBookings, Invoice, Contact, About, FAQ, Legal, Dashboard, Login, Signup, ForgotPassword, ResetPassword, VerifyEmail, NotFound, admin/{AdminLayout,Overview,Fleet,Bookings,Users,Messages,Payments,Kyc,AuditLogs}
│  │  ├─ components/            # Navbar, Footer, HeroSection, CarCard, BrandMarquee, ProtectedRoute, PaymentStep, ErrorBoundary, OfflineBanner, CookieBanner, PageMetadata
│  │  ├─ services/              # api (central axios + interceptors), authServices, vehicleServices, bookingServices, paymentServices, contactServices, adminServices
│  │  └─ utils/                 # authRedirect, formatters (formatINR/formatCurrency, UTC/timezone dates, resolveMediaUrl), razorpay
│  ├─ public/Assets/Img/        # brand/hero images + root robots.txt & sitemap.xml
│  └─ .env.example
├─ tests/                       # test_api.py, test_auth.py, test_bookings.py, test_payments.py, test_admin.py, test_security.py, conftest.py
└─ Document/                    # human docs; partially stale, see §10
```

---

## 4. Commands

```bash
# Database (local development)
docker compose up -d mongo   # mongodb://127.0.0.1:27017/autosphere

# Backend (port 5000)
cd Backend && npm install
npm run dev            # nodemon server.js
npm start              # node server.js
npm run seed           # idempotent: admin from env + demo vehicles if empty
npm test               # node --test tests/*.test.js (needs reachable MongoDB)
npm run test:coverage  # node --test --experimental-test-coverage --test-coverage-lines=60 tests/*.test.js

# Frontend (port 5173)
cd frontend && npm install
npm run dev
npm run build
npm run lint
npm run test:unit      # node --test tests/*.test.mjs
npm run test:e2e       # playwright test (retries: 0)

# Tests (app must be running, or pass --base-url)
cd tests && pytest -v --base-url http://localhost:5000
# Env override: AUTOSPHERE_BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
```

**Backend environment** (`Backend/.env`)

| Variable | Required | Purpose |
| :-- | :-- | :-- |
| `MONGO_URI` | Yes | Local or Atlas connection string |
| `JWT_SECRET` | Yes | Access token signing (>= 32 chars); server exits 1 if short/missing |
| `JWT_ACCESS_EXPIRES_IN` | No | Default `15m` |
| `JWT_REFRESH_EXPIRES_IN` | No | Default `7d` (falls back to `JWT_EXPIRES_IN` then `7d`) |
| `JWT_REFRESH_SECRET` | No | Optional separate secret (>= 32 chars); derived via HMAC from `JWT_SECRET` if omitted |
| `PORT` | No | Default 5000 |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | For `npm run seed` | Admin account created/synced by bootstrap; also used by admin tests |
| `ADMIN_NAME`, `ADMIN_PHONE` | No | Optional profile for the bootstrapped admin |
| `CLIENT_ORIGIN` | Yes in prod | Comma-separated CORS + cookie CSRF allowlist (dev defaults to `http://localhost:5173,http://127.0.0.1:5173`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | No (dev) | SMTP config for verification/reset emails; logs link to stdout in dev when omitted |
| `BOOKING_HOLD_MINUTES` | No | Unpaid `Pending` hold lifetime in minutes (default `15`) |
| `BOOKING_CANCEL_CUTOFF_HOURS` | No | Hours before pickup allowing confirmed cancellation (default `24`) |
| `MAX_BOOKING_DAYS` | No | Maximum rental duration in days (default `30`) |
| `BOOKING_SERVICE_FEE_INR` | No | Flat INR service fee (default `199`) |
| `BOOKING_TAX_RATE_PERCENT` | No | Configurable tax % (default `0` pending CA GST confirmation) |
| `RAZORPAY_MODE` | No | `test` (default — blocks non-`rzp_test_*` keys) or `live` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | For payments | Razorpay test-mode API & webhook HMAC secrets (payment endpoints return `503` if unset) |
| `STORAGE_SIGNING_SECRET` | No | Optional HMAC signing key for `/api/uploads/:key` URLs (derived via domain-separated HMAC from `JWT_SECRET` when omitted) |
| `TRUST_PROXY`, `RATE_LIMIT_*` | No | Reverse proxy hop setting (`TRUST_PROXY=1`) and optional per-limiter request thresholds (`RATE_LIMIT_GLOBAL_MAX`, `CONTACT_MAX`, etc.) |
| `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `COMPANY_GSTIN`, `COMPANY_SAC_CODE` | No | Seller metadata for atomic invoices (placeholders until Phase 7) |

**Frontend environment**

| Variable | Purpose |
| :-- | :-- |
| `VITE_API_URL` | API origin, e.g. `http://localhost:5000`; services append `/api` |

---

## 5. API surface (current, as implemented)

| Method | Path | Auth | Behavior |
| :-- | :-- | :-- | :-- |
| GET | `/` | Public | Health: `{ success, message, requestId }` |
| GET | `/api/health` | Public | Minimal readiness probe: `{ success, status, service, database, timestamp, requestId }` |
| POST | `/api/auth/register` | Public (rate limited) | Requires name, email, phone, password (min 8); sets `httpOnly` refresh cookie + sends verification email; returns `{ success, token, user }` |
| POST | `/api/auth/login` | Public (lockout: 5 fails/15m -> 429) | Email + password; resets lockout on success; sets `httpOnly` refresh cookie; returns `{ success, token, user }` |
| POST | `/api/auth/refresh` | Refresh cookie + CSRF | Exchanges valid `autosphere_refresh` cookie (`X-Requested-With: XMLHttpRequest` + allowlisted Origin) for fresh access token |
| POST | `/api/auth/logout` | Bearer or cookie + CSRF | Increments `tokenVersion`, revoking existing access/refresh tokens, and clears refresh cookie |
| GET | `/api/auth/me` | Bearer | Verifies access token + `tokenVersion` + `isActive`; returns `{ success, user }` |
| POST | `/api/auth/forgot-password` | Public (rate limited) | Non-enumerating; stores 30m hashed reset token and sends reset link |
| POST | `/api/auth/reset-password` | Public (rate limited) | Validates single-use reset token, sets new password, bumps `tokenVersion`, clears refresh cookie |
| POST | `/api/auth/verify-email` | Public (rate limited) | Validates single-use verification token and sets `emailVerified: true` |
| POST | `/api/auth/resend-verification` | Bearer (rate limited) | Sends fresh 24h verification email if unverified |
| GET | `/api/vehicles` | Public | Filterable, paginated vehicle list (`{ success, count, pagination, vehicles }`) |
| POST | `/api/vehicles/search` | Public | Filters: `query`, `category`, `brand`, `location`, `fuelType`, `transmission`, `seats`, `minPricePerDay`, `maxPricePerDay`, `available`, `pickupDate`/`returnDate`, pagination/sort |
| GET | `/api/vehicles/:id/availability` | Public | Live availability check for `?from=&to=` against status, blackouts, and active holds |
| GET | `/api/vehicles/:id` | Public | Single vehicle |
| POST | `/api/vehicles` | Admin | Create; supports Phase 2 inventory fields (`location`, `registrationNumber`, `status`, `deposit`, `mileageLimitPerDay`, `images`, `blackoutDates`) |
| PUT/PATCH | `/api/vehicles/:id` | Admin | Update (`returnDocument: 'after'`) keeping `status` and `available` synchronized |
| DELETE | `/api/vehicles/:id` | Admin | Delete |
| GET/POST | `/api/bookings/quote` | Public | Live server-authoritative INR quote + availability check for vehicle/dates/plan/add-ons |
| POST | `/api/bookings` | Auth (customer/admin) | Atomic overlap check + server INR pricing + `Pending` hold (`holdExpiresAt`) + `Idempotency-Key` support |
| GET | `/api/bookings/me` | Auth | Lists authenticated user's bookings (after expiring stale holds) |
| GET | `/api/bookings/:id` | Auth | Single booking with owner-or-admin check (no `userId` in URL) |
| GET | `/api/bookings/:id/quote` | Auth | Stored breakdown or live extension quote (`?newReturnDate=`) |
| POST/PATCH | `/api/bookings/:id/cancel` | Auth | Cancel with ownership check, state machine, and 24h confirmed cutoff rule |
| POST/PATCH | `/api/bookings/:id/extend` | Auth | Atomic overlap re-check + server INR recalculation |
| PATCH | `/api/bookings/:id/status` | Admin | Enforced state machine transition (`Pending → Confirmed → Active → Completed / Cancelled`) |
| POST | `/api/contact` | Public | Create message |
| GET | `/api/contact` | Admin | Returns all messages with optional `?status=` filter and populated `handledBy` |
| PATCH | `/api/contact/:id` | Admin | Updates triage `status` (`New|Read|InProgress|Resolved|Closed`), `adminNotes`, `handledBy`, `handledAt`; writes audit log |
| GET | `/api/admin/stats` | Admin | Aggregates live counts and INR revenue from Fleet, Bookings, Users, Contacts, Payments, AuditLogs |
| GET | `/api/admin/bookings` | Admin | Paginated/filtered reservations with customer, vehicle, and payment summary |
| GET | `/api/admin/users` | Admin | Paginated/searchable user directory with booking counts (sensitive hashes excluded) |
| PATCH | `/api/admin/users/:id` | Admin | Activate/deactivate or change role; blocks self-demotion/deactivation; bumps `tokenVersion`; writes audit log |
| GET | `/api/admin/payments` | Admin | Filterable Razorpay ledger with invoice metadata and reconciliation metrics |
| GET | `/api/admin/audit-logs` | Admin | Immutable admin mutation trail filterable by entity type, action, entity ID |
| POST | `/api/admin/uploads` | Admin | Multipart `image` upload (≤ 5 MB), magic-byte validation (JPEG/PNG/WebP), metadata stripping, persists `MediaAsset`, returns `fleetUrl` + HMAC `signedUrl` |
| GET | `/api/uploads/fleet/:key` | Public (fleet-scoped) | Serves sanitized `scope: 'fleet'` images with `X-Content-Type-Options: nosniff` |
| GET | `/api/uploads/:key` | Signed HMAC | Verifies `?exp=&sig=` via `timingSafeEqual` and serves sanitized `MediaAsset` (`403` on expired/tampered) |
| POST | `/api/payments/order` | Auth | Creates Razorpay INR order from `booking.priceBreakdown.rentalTotal`; rejects client `amount`/`status`; supports `Idempotency-Key` |
| POST | `/api/payments/verify` | Auth | Verifies Checkout HMAC signature + Razorpay payment cross-check; confirms booking & issues atomic invoice |
| POST | `/api/payments/webhook` | Gateway HMAC | Raw body preserved (`express.raw`), verifies `X-Razorpay-Signature`, deduplicates `rawEventIds`, monotonic updates |
| POST | `/api/payments/:id/refund` | Admin | Full or partial Razorpay refund with reason, bounds check, and `Idempotency-Key` |
| GET | `/api/payments/me` | Auth | Lists authenticated user's payment records and invoice summaries |
| GET | `/api/payments/:id/invoice` | Auth | Ownership-checked GST invoice JSON or downloadable HTML (`?format=html`) |

**Response & error shape:** Centralized JSON error contract via `validateMiddleware` and `errorMiddleware`: `{ success: false, message, code, errors?, requestId }`; all responses carry `X-Request-Id` and security headers from `helmet`. Malformed JSON returns `400 INVALID_JSON`; NoSQL `$` or prototype operators return `400 NOSQL_OPERATOR_REJECTED`; unknown `/api/*` routes return `404 ROUTE_NOT_FOUND`; internal `500` details and stacks are suppressed in production.

---

## 6. Data models (current fields)

**User** — `name` (2–80), `email` (unique, lowercase, regex), `phone` (7–20, normalized, required), `password` (8–128, `select: false`, bcrypt cost 12), `role` (`customer|admin`), `isActive` (default true), `tokenVersion` (default 0), `emailVerified` (default false), `emailVerificationTokenHash/ExpiresAt` (`select: false`), `passwordResetTokenHash/ExpiresAt` (`select: false`), timestamps.

**Vehicle** — `name, brand, model, category, year, location, registrationNumber (unique partial), status (Available|Maintenance|Retired), transmission (Manual|Automatic), fuelType (Petrol|Diesel|Electric|Hybrid|CNG), seats, pricePerDay, deposit, mileageLimitPerDay, image, images[], description, features[], blackoutDates[], available (bool)`, timestamps.

**Booking** — `user` ref, `vehicle` ref, `pickupDate`, `returnDate`, `pickupLocation`, `dropoffLocation`, `totalDays` (min 1), `totalPrice` (min 0), `currency` (`INR`), `protectionPlan`, `addOns[]`, `priceBreakdown` snapshot, `status` (`Pending|Confirmed|Active|Completed|Cancelled`, default **`Pending`**), `paymentStatus` (`Unpaid|Paid|Refunded`, default `Unpaid`), `holdExpiresAt`, `idempotencyKey` (unique per user partial), `cancellation`, `agreementAcceptedAt`, timestamps.

**Contact** — `name, email, phone, subject (default 'General Inquiry'), message, status (New|Read|InProgress|Resolved|Closed), adminNotes, handledBy, handledAt`, timestamps.

**AuditLog** — `actor, actorEmail, action, entityType (Vehicle|Booking|User|Contact|Payment|MediaAsset), entityId, before (redacted), after (redacted), metadata, ip, userAgent`, timestamps.

**MediaAsset** — `key (UUID.ext unique), scope (fleet|private), mimeType (image/jpeg|image/png|image/webp), sizeBytes, data (stripped Buffer), sha256, originalName, uploadedBy`, timestamps.

**Payment** — `booking` ref, `user` ref, `provider` (`razorpay`), `mode` (`test|live`), `orderId` (unique), `paymentId` (unique partial), `amount`, `amountPaise`, `currency` (`INR`), `status` (`Created|Authorized|Captured|Failed|PartiallyRefunded|Refunded`), `method`, `idempotencyKey` (partial unique), `refunds[]`, `refundedAmount`, `rawEventIds[]`, `statusHistory[]`, `failureReason`, `verifiedAt`, `capturedAt`, timestamps.

**Invoice / Counter** — `Counter` (`_id`, `seq`) for collision-safe sequential numbering (`AS-INV-YYYY-NNNNNN`); `Invoice` stores `invoiceNumber`, `booking` (unique), `payment`, `user`, `seller`, `customer`, `vehicleSummary`, `lineItems[]`, `taxRatePercent`, `taxableAmount`, `taxAmount`, `totalAmount`, `securityDeposit`, `status`.

**Reservation** — removed in P0-09 (unused legacy model deleted).

---

## 7. Frontend routing and state

| Path | Component | Notes |
| :-- | :-- | :-- |
| `/` | Home | Live featured fleet from `/api/vehicles`, INR formatting, quick search |
| `/cars` | Cars | Fetches live fleet & search availability with explicit error/retry (no fake fallback catalog) |
| `/booking` | Booking | Live INR catalog, server quotes (`POST /api/bookings/quote`), availability check, login gate, idempotent `Pending` hold + Razorpay `PaymentStep` + legal policy links |
| `/my-bookings` | MyBookings (Protected) | Server-backed bookings list, status filters, inline Razorpay checkout, invoice links, cancel & extend with live quotes |
| `/invoices/:id` | Invoice (Protected) | Printable & HTML-downloadable GST invoice / receipt |
| `/contact` | Contact | Validated API submission, honeypot field, inline errors, `429` retry countdown |
| `/about`, `/faq` | About, FAQ | Honest platform highlights & live booking/cutoff FAQ copy |
| `/terms`, `/privacy`, `/refund-policy`, `/rental-agreement` | Legal | Pre-launch policy pages aligned with live booking/refund/auth behavior (legal review pending Phase 7) |
| `/dashboard` | Dashboard (Protected) | Real user greeting, verification banner, live reservations & net INR spend from `getMyBookings`/`getMyPayments` |
| `/admin` | AdminLayout (Protected: `admin`) | Full operational console (`Overview`, `Fleet`, `Bookings`, `Users`, `Messages`, `Payments`, `AuditLogs`) |
| `/login`, `/signup` | Login, Signup | Real API auth via `AuthContext`; no fake social buttons; honors safe `?next=` |
| `/forgot-password`, `/reset-password`, `/verify-email` | Auth recovery/verification | Wired to backend single-use hashed token endpoints |
| `*` | NotFound | 404 fallback page |

- Navbar/Footer hidden on `/dashboard`, `/admin/*`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`.
- `AuthContext` (`frontend/src/context/AuthContext.jsx`) keeps access JWT in memory, hydrates on reload via `POST /api/auth/refresh` + `GET /api/auth/me`, and handles logout redirect cleanly.
- `api.js` is the single axios client used by all services (`authServices`, `vehicleServices`, `bookingServices`, `contactServices`), attaching Bearer token and refreshing on 401.

---

## 8. Conventions to follow

- Backend: CommonJS, controller functions exported at the bottom, `try/catch` with explicit status codes, `protect` before `authorize`.
- Frontend: function components, hooks, Tailwind utility classes, `lucide-react` icons, default exports for pages/components.
- Styling: follow `Document/design_style_guide.md`. Existing auth pages use a gold/charcoal palette (`#b58918`, `#111315`, `#f4f5f7`), which differs from the older blue token table. Do not restyle wholesale without a logged decision; match the page you are editing.
- Currency: INR everywhere (ADR-004). Use `Intl.NumberFormat('en-IN')`, never hand-rolled `toLocaleString` variants.
- Dates: store UTC, format explicitly with timezone.
- No new dependency without a logged decision. No TypeScript migration.

---

## 9. Known traps (do not "fix" blindly)

1. **Resolved in P0-05:** `Backend/server.js` previously called `dns.setServers(...)`. Do not re-add hardcoded DNS overrides.
2. **Resolved in P0-06:** `tests/confest.py` was renamed to `tests/conftest.py`. Keep all shared pytest fixtures there.
3. **Resolved in P2-01/P2-02:** `Vehicle.location`, `registrationNumber`, `status`, `deposit`, `mileageLimitPerDay`, and search filters (`transmission`, `seats`, `available`, date range) are now implemented.
4. **Resolved in P2-06:** Booking status now defaults to `Pending` with explicit state machine transitions (`Pending → Confirmed → Active → Completed / Cancelled`).
5. **Resolved in P1-06:** All frontend services now share the centralized axios instance in `api.js`.
6. **Resolved in P1-05:** `/Dashboard`, `/profile`, and `/auth` mismatches were normalized to `/dashboard` and `/login`, with a `*` 404 fallback.
7. **`frontend/public/Assets/Img`** paths are absolute (`/Assets/...`). Vite serves them from `public`; do not import them as modules.
8. **Resolved in P6-01:** Mock samples and fake tier badges in `Dashboard.jsx` were replaced with live `getMyBookings` / `getMyPayments` data.
9. **Resolved in P2-03/P2-04:** Availability now checks vehicle status, blackout dates, and overlapping active/non-expired holds atomically.
10. **`Document/progress_tracker.md` and `Document/decision_log.md` were stale.** They were rewritten against the code on 2026-12-12. Keep them that way: no claim without a check.
11. **The server refuses to boot on bad config.** `Backend/config/validateEnv.js` exits 1 when `MONGO_URI` or `JWT_SECRET` is missing or `JWT_SECRET` < 32 characters. A "server exits immediately" report is usually this check, not a crash.

---

## 10. Where to add things

| Need | Location |
| :-- | :-- |
| New API resource | `Backend/models/`, `controllers/`, `routes/`, register in `server.js` |
| Cross-cutting backend logic | `Backend/services/` (create; pricing, availability, invoices) |
| Reusable middleware | `Backend/middleware/` |
| New screen | `frontend/src/pages/`, route in `App.jsx` |
| Shared UI | `frontend/src/components/` |
| API calls | `frontend/src/services/` (one module per resource, axios instance) |
| Auth/session state | `frontend/src/context/AuthContext.jsx` (create in P1-04) |
| Agent knowledge | `.agent/` (decision, context, security/legal) |
| Human-facing status | `Document/progress_tracker.md` |

---

## 11. Verification expectations

Before reporting a change complete:

```bash
# backend syntax/start (needs MongoDB)
cd Backend && node --check server.js && npm run dev

# frontend (if touched)
cd frontend && npm run build

# tests (once harness is fixed)
pytest tests/ -v
```

- Do not claim tests pass unless you ran them in this session and saw the summary line.
- Do not claim a UI change "looks right" unless you viewed it; otherwise state that it was not visually verified.
- If MongoDB is unavailable, report the backend as unverified rather than assuming it works.

---

## 12. Related documents

| Document | Purpose | Trust level |
| :-- | :-- | :-- |
| `implementation_plan.md` | Phased work, acceptance criteria | Current |
| `.agent/decision.md` | Decisions and open questions | Current |
| `.agent/security-legal.md` | Security/compliance gates | Current |
| `AGENTS.md` | Reading order and working rules | Current |
| `Document/design_style_guide.md` | Visual tokens and layout rules | Reference; palette partly diverges from auth pages |
| `Document/progress_tracker.md` | Current baseline progress | Rewritten from code in P0-08 |
| `Document/decision_log.md` | Historical backend log | Historical only; superseded by `.agent/decision.md` |
