# AutoSphere — Agent Decision Log

> **Read this before exploring the codebase.** It records decisions that are not obvious from the code, so agents do not re-derive them or accidentally reverse them.
> Newest decisions go at the bottom of Section 2. Keep entries short. Do not paste code here.

---

## 1. How to use this file

### When to log a decision

Log anything a future agent could reasonably undo or re-litigate:

- Provider or dependency choice (payment, email, storage, monitoring).
- Schema, API contract, or state-machine changes.
- Security or auth approach (token storage, cookie policy, RBAC rules).
- Business rules (pricing, cancellation windows, deposits, taxes, eligibility).
- Deliberate deviations from the plan, and why.
- Known debt accepted with a removal condition.

Do **not** log: routine bug fixes, styling tweaks, renames, or anything fully explained by the diff.

### Entry template

```md
### ADR-XXX — Title
- **Date:** YYYY-MM-DD
- **Status:** Proposed | Accepted | Superseded by ADR-YYY
- **Context:** What forced a choice (1–3 sentences).
- **Decision:** What we will do (1–3 sentences, testable).
- **Consequences:** Trade-offs, follow-up tasks, or debt.
- **Files:** Main paths affected.
```

### Rules

1. One decision per entry. Do not edit accepted decisions; supersede them.
2. If code and this log disagree, the code is wrong or the log is stale — fix one immediately.
3. Reference task IDs from `implementation_plan.md` where relevant.
4. Never record secrets, tokens, connection strings, or personal data here.

---

## 2. Decision register

### ADR-001 — Frontend HTTP client is axios with an env-driven base URL
- **Date:** 2026-12-11
- **Status:** Accepted
- **Context:** `frontend/src/services/api.js` imported `axios` but it was missing from `package.json`; the base URL was hardcoded, so the freshly created `frontend/.env` had no effect.
- **Decision:** Keep axios as the single HTTP client, read `VITE_API_URL` (default `http://localhost:5000`), and build `baseURL` as `${VITE_API_URL}/api`.
- **Consequences:** Auth/booking services still use raw `fetch`; Phase 1 task P1-06 consolidates them onto the axios instance. Until then, both paths must respect the same env var.
- **Files:** `frontend/src/services/api.js`, `frontend/package.json`, `frontend/.env.example`

### ADR-002 — Database configuration is environment-driven; no hardcoded cluster host
- **Date:** 2026-12-11
- **Status:** Accepted
- **Context:** `Backend/config/db.js` resolved a hardcoded Atlas SRV host and aborted when DNS failed, which blocked fresh local and hosted setups.
- **Decision:** Require `MONGO_URI`, connect with Mongoose defaults, and fail with an actionable message if it is missing. Hosted Atlas and local Mongo are both valid.
- **Consequences:** `dns.setServers` still exists in `Backend/server.js` from an earlier Windows workaround; it must be removed in P0-05. Document the SRV workaround instead of forcing Google DNS in application code.
- **Files:** `Backend/config/db.js`, `Backend/.env.example`, `Backend/server.js`

### ADR-003 — Authentication is JWT Bearer with role claims (interim)
- **Date:** 2026-12-11
- **Status:** Superseded by ADR-014 (Phase 1, 2026-12-12)
- **Context:** The backend already issues 7-day JWTs containing `{ id, role }`; the frontend currently fakes sessions in localStorage.
- **Decision:** Keep JWT access tokens and the `protect` / `authorize(...roles)` middleware contract. Phase 1 wires the real API and introduces an auth context.
- **Consequences:** Storing the token in localStorage is XSS-exposed. Phase 1 task P1-09 must either implement an httpOnly refresh-cookie flow or log time-boxed debt. Adding `tokenVersion` (P1-08) enables revocation without changing the middleware interface.
- **Files:** `Backend/controllers/authController.js`, `Backend/middleware/authMiddleware.js`, `frontend/src/services/authServices.js`

### ADR-004 — INR is the canonical currency
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** The UI mixes `$` and `₹` for the same booking, and the catalog already formats prices in INR.
- **Decision:** All prices, bookings, payments, and invoices are stored and charged in INR. Display goes through a single `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })` helper.
- **Consequences:** Payment provider must support INR and settlement in India. Any future multi-currency work requires a new decision and a currency field on Booking/Payment.
- **Files:** `frontend/src/pages/Booking.jsx`, `frontend/src/pages/Cars.jsx`, `Backend/models/Booking.js`

### ADR-005 — Fix-before-feature phase ordering
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** The audit found fake auth, fake payments, mock dashboard data, and unenforced availability, while docs claimed these were complete.
- **Decision:** Work order is Phase 0 → 1 → 2 → 3 → 4 → 5/6/7 → 8 → 9, with Phase 10 continuous. No new growth features (Phase 11) before the launch gate. P0 items block their phase, and fake user-facing flows are removed or hidden immediately, not "later".
- **Consequences:** Some attractive features (loyalty, reviews, telemetry) are deferred. Any exception must be logged here with a reason and expiry.
- **Files:** `implementation_plan.md`

### ADR-006 — The server owns money, identity, and availability
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** The current payment route trusts a client `amount`; booking routes accept `userId` from the URL; availability is a manual boolean.
- **Decision:** Derive user identity from the verified token, compute prices from the database with a stored breakdown, and enforce date-overlap availability atomically inside the booking transaction. Client-supplied totals, roles, statuses, and user ids are ignored or rejected.
- **Consequences:** Requires a pricing service, availability service, and idempotency keys. Frontend quote values are display-only. Any endpoint that still accepts these fields from a client is a defect.
- **Files:** `Backend/controllers/bookingController.js`, `Backend/controllers/paymentController.js`, `Backend/services/` (new)

### ADR-007 — Standard API response and error shape going forward
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** Responses are inconsistent (`{success, message}` in some controllers, `{message}` in others, `{token, user}` in auth).
- **Decision:** New and touched endpoints return success as `{ success: true, data: ... }` and errors as `{ success: false, message, code?, errors? }`, with correct HTTP status codes. Auth keeps `{ token, user }` at the top level for compatibility until P1-06 migrates the client.
- **Consequences:** Existing frontend services read top-level fields; migrate them alongside their endpoints rather than in a sweeping rewrite. Do not leak stack traces or internal error messages in production.
- **Files:** `Backend/controllers/*`, `frontend/src/services/*`

### ADR-008 — Payment gateway is not chosen yet; the simulated charge is not a payment
- **Date:** 2026-12-12
- **Status:** Superseded by ADR-018 (Phase 3, 2026-12-12)
- **Context:** `POST /api/payments/charge` fabricates a success, is unauthenticated, and trusts the client amount. The catalog did not return a vetted payment provider.
- **Decision:** Do not build on the simulated endpoint. Evaluate Razorpay (INR-first, India payouts, refunds, webhooks) against Stripe before Phase 3, and record the chosen provider, fees, KYC requirements, and webhook secret handling here.
- **Consequences:** Phase 3 cannot start until the owner decides. No route may set `paymentStatus = 'Paid'` without a verified gateway response or webhook.
- **Files:** `Backend/controllers/paymentController.js`, `Backend/routes/paymentRoutes.js`

### ADR-009 — Test suite must produce a real signal before it is trusted
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** `tests/confest.py` is misspelled so fixtures do not load; several assertions pass on empty result sets; the documented "32/32 passing" could not be reproduced in this environment.
- **Decision:** Treat the suite as unverified until P0-06/P0-07 are complete. Fix the harness, require non-vacuous assertions, and run in CI before quoting test status in any documentation.
- **Consequences:** Do not report "tests pass" based on prior docs. Update `Document/progress_tracker.md` to state the verification command and date.
- **Files:** `tests/confest.py`, `tests/test_api.py`, `tests/pyproject.toml`
- **Update 2026-12-12 (P0-06/P0-07 partial):** Harness fixed (`tests/conftest.py`, Python `>=3.13`, `pytest` option for base URL). Verified against a scratch database: `32 passed` (previously 4 admin tests silently skipped because the suite's default admin email did not match the bootstrap admin). Non-vacuous assertion work remains P0-07.

### ADR-010 — Local development database runs in Docker Compose; Atlas stays the hosted option
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** The backend cannot start without MongoDB, and neither a local daemon nor a reachable database was guaranteed during the audit. Onboarding required a manual Atlas account.
- **Decision:** Commit a single-service `docker-compose.yml` (`mongo:7`, bound to `127.0.0.1:27017`, named volume, healthcheck). Document `docker compose up -d mongo` as the default dev database and keep Atlas as an alternative via `MONGO_URI`. No other services are containerized yet.
- **Consequences:** `Backend/.env.example` defaults to `mongodb://127.0.0.1:27017/autosphere`. Docker must be running for the local option; Atlas still satisfies Phase 0 if Docker is unavailable. Production hosting is untouched (Phase 9).
- **Files:** `docker-compose.yml`, `Backend/.env.example`, `.agent/context.md`

### ADR-011 — One idempotent bootstrap (`npm run seed`) replaces `seed.js`
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** `Backend/seed.js` only upserted demo cars, was not wired to an npm script, and forced a DNS override. There was no path to a working admin account, so admin endpoints and admin tests were unreachable.
- **Decision:** Replace it with `Backend/scripts/bootstrap.js` run via `npm run seed`. It validates `MONGO_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, then (1) creates the admin or syncs its password/role/active flag from env, and (2) inserts demo vehicles only when the collection is empty. Demo prices are INR-scale to match ADR-005.
- **Consequences:** Re-running the script is safe and converges the admin to `.env`. It deliberately resets the admin password to `ADMIN_PASSWORD`, so that value is the source of truth for development. It must never be run against production. Demo data disappears automatically once real fleet data exists.
- **Files:** `Backend/scripts/bootstrap.js`, `Backend/package.json`, `Backend/.env.example`

### ADR-012 — No boot-time DNS overrides or import-time logging
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** `server.js` and `seed.js` forced `dns.setServers(['8.8.8.8', '8.8.4.4'])`, which breaks on locked-down networks and hides misconfiguration. `vehicleRoutes.js` logged handler types on import, and `db.js` logged DNS servers on every connect.
- **Decision:** Remove all of it. DNS is owned by the OS/deployment environment; connectivity failures surface through the driver's own connection error, which `connectDB` reports and exits on.
- **Consequences:** If a specific environment needs custom resolvers, set them outside the app (container/host config). Route modules stay silent on import.
- **Files:** `Backend/server.js`, `Backend/config/db.js`, `Backend/routes/vehicleRoutes.js`, `Backend/scripts/bootstrap.js`

### ADR-013 — Boot stops on bad config; tests must be able to fail
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** A missing `MONGO_URI` failed inside `connectDB` with a driver error, and a short `JWT_SECRET` only failed at the first login. Separately, the test suite reported green while several assertions accepted an empty list, and `GET /api/contact` returned every contact message to anyone.
- **Decision:** (1) `Backend/config/validateEnv.js` runs before the Express app is built and exits with code 1 listing each problem (`MONGO_URI` missing, `JWT_SECRET` missing, `JWT_SECRET` < 32 characters). (2) Vehicle and search tests require a non-empty catalog and fail with the instruction `Run npm run seed`. (3) `GET /api/contact` now requires `protect` + `authorize('admin')`; `POST /api/contact` stays public. (4) Dead `models/Reservation.js` deleted.
- **Consequences:** The server refuses to boot with a dev-only weak secret, so `.env` must hold at least 32 characters (the checked-in `.env` already does). Tests now fail on an unseeded database by design; that is a setup error, not a code error. Search filters that the API ignores (`transmission`, `seats`, `available`) lost their tests instead of keeping assertions that passed for the wrong reason; restoring them is Phase 2 work.
- **Files:** `Backend/config/validateEnv.js`, `Backend/server.js`, `Backend/routes/contactRoutes.js`, `tests/test_api.py`, `Document/progress_tracker.md`, `Document/decision_log.md`

### ADR-014 — Short-lived in-memory access tokens with httpOnly refresh cookies (supersedes ADR-003)
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** ADR-003 stored JWTs in `localStorage` as interim debt pending P1-09. Keeping JWTs in `localStorage` exposes user sessions to XSS.
- **Decision:** Store short-lived access JWTs (`JWT_ACCESS_EXPIRES_IN`, default `15m`) strictly in React memory (`AuthContext` + `api.js` interceptor), paired with a `7d` refresh JWT (`JWT_REFRESH_EXPIRES_IN`) in an `httpOnly`, `SameSite=Lax`, `Secure` (in production) cookie scoped to `/api/auth`. `POST /api/auth/refresh` exchanges the cookie for a fresh access token; `POST /api/auth/logout` clears the cookie and increments `User.tokenVersion`. Cookie-authenticated `/refresh` and `/logout` validate `CLIENT_ORIGIN` + custom header (`X-Requested-With: XMLHttpRequest`) for CSRF protection. JSON responses from `register` and `login` still include `{ token, user }` for Bearer API clients/tests.
- **Consequences:** CORS switches from open `cors()` to an explicit `CLIENT_ORIGIN` allowlist with `credentials: true` (`http://localhost:5173,http://127.0.0.1:5173` fallback in non-production). Existing `Backend/.env` files without `JWT_REFRESH_SECRET` derive a distinct HMAC refresh key from `JWT_SECRET` so access and refresh tokens cannot be confused.
- **Files:** `Backend/server.js`, `Backend/utils/authTokens.js`, `Backend/utils/cookies.js`, `Backend/controllers/authController.js`, `Backend/middleware/authMiddleware.js`, `frontend/src/services/api.js`, `frontend/src/context/AuthContext.jsx`

### ADR-015 — Nodemailer SMTP for verification and password reset, with dev-console fallback (Q4 / D6)
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** P1-10 requires single-use, time-limited, hashed tokens for email verification and password reset, and open question Q4/D6 requires choosing the transactional email provider.
- **Decision:** Add `nodemailer` (`Backend/package.json`) behind `Backend/services/emailService.js`. When `SMTP_HOST` is configured, mail sends over SMTP (`SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`). When `SMTP_HOST` is unset in non-production, `emailService` logs the dev verification/reset URL to server stdout; in production, unconfigured SMTP fails the send without exposing raw tokens in API responses. Users may log in while `emailVerified` is `false` and see a verification banner with resend support; strict verification gating stays for checkout/KYC in Phase 2/7.
- **Consequences:** Works immediately in local development with zero external API keys while remaining provider-agnostic for staging/production SMTP (SES, Postmark, Resend SMTP, Brevo). Before public launch (Phase 9), configure real `SMTP_*` credentials and SPF/DKIM/DMARC.
- **Files:** `Backend/package.json`, `Backend/services/emailService.js`, `Backend/models/User.js`, `Backend/controllers/authController.js`, `Backend/.env.example`

### ADR-016 — Zero-dependency auth rate limiting and failed-login lockout
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** P1-11 requires blocking brute-force login attempts (5 failed logins per identifier/IP per 15 min → 429) and rate-limiting sensitive auth endpoints without bloating dependencies.
- **Decision:** Implement a sliding/window rate limiter and failed-login tracker in `Backend/middleware/rateLimitMiddleware.js` using standard Node data structures (zero new npm packages). Failed logins are counted per `(normalizedEmail, IP)` and per `normalizedEmail` (5 failed attempts in 15 min → `429` with `Retry-After` header); successful login resets both counters. Public auth endpoints (`/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `/refresh`) also enforce per-IP window limits.
- **Consequences:** Single-instance memory store works cleanly for local dev and current MVP architecture; multi-instance horizontal scaling in Phase 9 should back this store with Redis.
- **Files:** `Backend/middleware/rateLimitMiddleware.js`, `Backend/routes/authRoutes.js`, `Backend/controllers/authController.js`

### ADR-017 — Phase 2 booking rules: server INR pricing, state machine, hold expiry, and atomic overlap guard
- **Date:** 2026-12-12
- **Status:** Accepted (tax rate provisional pending CA review)
- **Context:** Phase 2 requires server-authoritative pricing, date-overlap prevention, booking state transitions, IDOR-free routes, and hold expiry. Open questions D2/D3/D4 need explicit defaults for implementation.
- **Decision:**
  1. **Pricing & Tax (`P2-05`, D3/D4):** Rental days use `ceil((return - pickup) / 24h)` (minimum 1 day). All calculations run in INR on the server (`pricingService.js`); client totals/discounts are ignored. Protection plans (`basic` ₹0/day, `standard` ₹400/day, `premium` ₹900/day), add-ons (`gps` ₹250/day, `delivery` ₹750 flat, `child_seat` ₹200/day), flat service fee (`BOOKING_SERVICE_FEE_INR`, default `199`), vehicle refundable `deposit` (default `5000`), and configurable `BOOKING_TAX_RATE_PERCENT` (default `0` until CA confirms GST treatment) are snapshotted in `Booking.priceBreakdown`.
  2. **State Machine & Cancellation (`P2-06`, `P2-09`, D2):** Bookings default to `Pending` (`Unpaid`) with `holdExpiresAt` (`BOOKING_HOLD_MINUTES`, default `15` min). Valid transitions: `Pending → Confirmed | Cancelled`, `Confirmed → Active | Cancelled`, `Active → Completed`. Customers can cancel `Pending` holds any time before pickup and `Confirmed` bookings at least `BOOKING_CANCEL_CUTOFF_HOURS` (`24`h default) before pickup; later confirmed cancellations require admin override.
  3. **Atomic Concurrency Guard (`P2-04`):** Booking creation and extension serialize per vehicle inside a Mongoose replica-set transaction (updating `Vehicle.bookingLockSeq` to force WiredTiger write-intent locking) and fall back to an in-process per-vehicle mutex when running on standalone MongoDB without a replica set. An optional per-user `idempotencyKey` prevents duplicate bookings on retries/double-clicks.
  4. **IDOR Removal (`P2-08`):** Drop `/api/bookings/user/:userId` and `/history`; customers access `/api/bookings/me` and ownership-checked `/api/bookings/:id`.
- **Consequences:** Existing `tests/test_api.py` booking assertions must migrate to `/api/bookings/me` and `/api/bookings/:id`, and `BOOKING_TAX_RATE_PERCENT` must be confirmed with a CA before Phase 7 launch.
- **Files:** `Backend/models/Vehicle.js`, `Backend/models/Booking.js`, `Backend/services/availabilityService.js`, `Backend/services/pricingService.js`, `Backend/services/holdExpiryService.js`, `Backend/controllers/bookingController.js`, `Backend/routes/bookingRoutes.js`

### ADR-018 — Razorpay (test-mode locked) for INR payments, webhooks, refunds, and atomic invoices (supersedes ADR-008)
- **Date:** 2026-12-12
- **Status:** Accepted (test mode only until Phase 9 launch gate)
- **Context:** ADR-008 and open question Q1/D1 required choosing an INR payment gateway before Phase 3. Owner selected Razorpay in test mode only.
- **Decision:**
  1. **Gateway & Test-Mode Lock (`P3-01`):** Install the official `razorpay` SDK (`Backend/package.json`) behind `Backend/services/razorpayService.js`. Default `RAZORPAY_MODE=test` and reject non-`rzp_test_*` keys unless explicitly switched to `live` for production launch. When Razorpay keys are absent in `.env`, payment/webhook endpoints return `503 GATEWAY_NOT_CONFIGURED` rather than faking success.
  2. **Money & Order Integrity (`P3-02`–`P3-04`):** Orders are created strictly from `Booking.priceBreakdown.rentalTotal` (`Booking.totalPrice`) in integer INR paise; client-supplied `amount`, `amountPaise`, or `paymentStatus` fields are rejected (`400`). Refundable deposits remain disclosed separately per ADR-017.
  3. **Webhooks & Refunds (`P3-05`–`P3-08`):** Delete the simulated `POST /api/payments/charge` route. `POST /api/payments/webhook` mounts `express.raw({ type: 'application/json' })` before `express.json()`, verifies `X-Razorpay-Signature` via HMAC-SHA256 + `timingSafeEqual`, deduplicates via `rawEventIds`, and enforces monotonic payment/booking transitions. Admin-only `POST /api/payments/:id/refund` validates reasons, amounts, and `Idempotency-Key`.
  4. **Invoices (`P3-10`):** Generate atomic sequential INR/GST invoices (`Counter` + `Invoice` models) with env-configurable entity/GST fields (`COMPANY_LEGAL_NAME`, `COMPANY_GSTIN`, `COMPANY_ADDRESS`, `BOOKING_TAX_RATE_PERCENT`) and printable/downloadable HTML receipt view.
- **Consequences:** Domestic Razorpay fees (~2% + GST) and merchant KYC (PAN, entity docs, bank verification) must be completed before switching `RAZORPAY_MODE=live` in Phase 9.
- **Files:** `Backend/package.json`, `Backend/services/razorpayService.js`, `Backend/models/Payment.js`, `Backend/models/Invoice.js`, `Backend/models/Counter.js`, `Backend/controllers/paymentController.js`, `Backend/routes/paymentRoutes.js`, `Backend/server.js`, `frontend/src/components/PaymentStep.jsx`, `frontend/src/pages/Invoice.jsx`

### ADR-019 — Admin audit logging and zero-disk-write image storage with magic-byte sniffing & metadata stripping
- **Date:** 2026-12-12
- **Status:** Accepted (MongoDB storage adapter replaceable by S3/CDN in Phase 9)
- **Context:** Phase 4 requires fleet image uploads (`P4-09`: validate type/size, strip metadata, serve via CDN or signed URL, no arbitrary local path writes) and immutable admin mutation auditing (`P4-08`) without introducing fragile external storage keys or native C++ build dependencies in local dev.
- **Decision:**
  1. **Upload Ingestion & Validation (`P4-09`):** Add `multer` (`memoryStorage`, 5 MB cap) in `Backend/package.json`. Validate uploaded bytes by magic-number sniffing (`JPEG`, `PNG`, `WebP` only; SVG/scripts rejected), strip EXIF/XMP/IPTC/COM/tEXt metadata chunks in pure Node (`Backend/services/storageService.js`), and store sanitized bytes in MongoDB `MediaAsset` keyed by random UUID — zero local filesystem path writes.
  2. **Signed & Fleet Image Serving:** `GET /api/uploads/:key?exp=&sig=` requires a non-expired HMAC-SHA256 signature (`UPLOAD_SIGNING_SECRET` or HMAC-derived from `JWT_SECRET`); fleet vehicle images (`scope: 'fleet'`) also expose `/api/uploads/fleet/:key` with `X-Content-Type-Options: nosniff` so catalog images do not break when signed tokens expire.
  3. **Audit Logging (`P4-08`):** Record `actor`, `actorEmail`, `action`, `entityType`, `entityId`, redacted `before`/`after` snapshots, IP, and User-Agent in `AuditLog` for every admin mutation (fleet CRUD, booking status/admin-cancel, user role/active changes, contact handling, refunds, uploads).
- **Consequences:** Works identically in Windows/Linux dev and CI with zero S3 credentials or native binary builds. When scaling fleet media CDN traffic in Phase 9, `storageService.js` can swap the persistence backend to S3/R2 while keeping the same API and validation pipeline.
- **Files:** `Backend/package.json`, `Backend/models/AuditLog.js`, `Backend/models/MediaAsset.js`, `Backend/services/auditService.js`, `Backend/services/storageService.js`, `Backend/controllers/adminController.js`, `Backend/routes/adminRoutes.js`, `Backend/routes/uploadRoutes.js`

### ADR-020 — Phase 5 security hardening: `helmet`, `zod` validation, Express-5-safe operator sanitization, and structured JSON logging
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** Phase 5 (`P5-02`, `P5-03`, `P5-04`, `P5-05`, `P5-06`, `P5-11`, `P5-12`) requires security headers (`helmet`), central schema validation for every route rejecting unknown/tampered money/role fields, Express-5-safe NoSQL/XSS sanitization, unified error responses with request IDs, and redacted structured logging. Express 5 defines `req.query` as a read-only getter, which breaks third-party middleware (`express-mongo-sanitize`) that reassigns `req.query`.
- **Decision:**
  1. **Dependencies:** Add `helmet` and `zod` to `Backend/package.json`. Keep rate limiting (`rateLimitMiddleware.js`), structured logging (`logger.js`), and recursive request sanitization (`sanitizeMiddleware.js`) zero-dependency in pure Node so they remain Express 5 compatible.
  2. **Validation (`P5-04`):** Centralize `zod` request schemas per resource under `Backend/validators/` with `validateMiddleware.js` returning `{ success: false, message, code: 'VALIDATION_ERROR', errors, requestId }`. Enforce `.strict()` on auth, bookings, payments, contact, and admin user mutations so unexpected money, role, status, or privilege escalation fields fail with `400`.
  3. **NoSQL & XSS Defense (`P5-05`):** Reject requests whose `req.body` or `req.query` contain `$`-prefixed keys (Mongo query operators like `$ne`, `$gt`, `$where`) or prototype-pollution keys (`__proto__`, `constructor`, `prototype`) with `400 NOSQL_OPERATOR_REJECTED`, and strip null bytes / unsafe control chars without breaking passwords or JSON structures.
  4. **Headers & Logging (`P5-02`, `P5-06`, `P5-11`):** Enable `helmet` with explicit Razorpay Checkout + Google Fonts CSP directives and production-only HSTS (`maxAge: 15552000`, `includeSubDomains`); attach `X-Request-Id` (`crypto.randomUUID()`), emit structured JSON request/error logs with sensitive headers/body fields redacted, add `/api/health`, and sanitize `/api` fallback 404s + 500 error responses.
- **Consequences:** All existing API contracts stay intact while invalid/tampered payloads and operator injection attempts fail consistently at the boundary. Single-node in-memory rate-limit counters stay documented for Redis backing before multi-instance Phase 9 deploy.
- **Files:** `Backend/package.json`, `Backend/server.js`, `Backend/config/validateEnv.js`, `Backend/services/logger.js`, `Backend/middleware/requestIdMiddleware.js`, `Backend/middleware/sanitizeMiddleware.js`, `Backend/middleware/validateMiddleware.js`, `Backend/middleware/rateLimitMiddleware.js`, `Backend/middleware/errorMiddleware.js`, `Backend/validators/*.js`, `frontend/src/pages/Contact.jsx`

### ADR-021 — Phase 7 legal/DPDP compliance: encrypted KYC vault, separate signup consents, data export, and anonymization
- **Date:** 2026-12-12
- **Status:** Accepted (counsel & CA sign-off required before public launch)
- **Context:** Phase 7 (`P7-01`–`P7-14`) requires operating entity disclosures, separate Terms/Privacy signup consents, cookie/analytics consent banner, DPDP Act 2023 data export and soft-delete anonymization, per-booking rental agreements, and private encrypted KYC document storage with scheduled retention cleanup.
- **Decision:**
  1. **Encrypted KYC Vault (`P7-09`):** Store verified, EXIF-stripped driver's license & government ID documents in MongoDB `KycDocument` encrypted at rest with AES-256-GCM (`KYC_ENCRYPTION_KEY` or HMAC-derived key from `JWT_SECRET`), zero plaintext disk writes, zero public URLs, masked numbers in listings (`****1234`), admin-only audited viewing (`KYC_DOCUMENT_VIEWED`, `Cache-Control: no-store`), and a scheduled retention job (`purgeExpiredKycDocuments`, `KYC_RETENTION_DAYS=90` default) honoring active-booking legal holds.
  2. **Separate Consents (`P7-06`):** `Signup.jsx` enforces two distinct unchecked boxes (Terms & Conditions, Privacy Policy) and submits `termsAccepted`, `privacyAccepted`, and `consentVersion` stored in `User.consents[]` with IP, user-agent, and UTC timestamp. Legacy API test clients omitting consent booleans remain compatible unless explicitly passing `false`.
  3. **DPDP Rights (`P7-08`, `P7-14`):** `GET /api/auth/me/export` returns a portable JSON archive of profile, consents, KYC metadata, bookings, payments, and invoices; `DELETE /api/auth/me` verifies password, blocks if `Pending|Confirmed|Active` bookings exist (`409`), and otherwise anonymizes PII (`deletedAt`, `tokenVersion++`, encrypted KYC purge).
- **Consequences:** All KYC documents stay private and encrypted in MongoDB until Phase 9 S3/KMS migration if needed; placeholders for entity GSTIN/legal registration must be replaced via env before launch.
- **Files:** `Backend/models/User.js`, `Backend/models/KycDocument.js`, `Backend/services/kycService.js`, `Backend/services/legalConfigService.js`, `Backend/controllers/kycController.js`, `Backend/routes/kycRoutes.js`, `Backend/routes/legalRoutes.js`, `Backend/controllers/authController.js`, `Backend/controllers/bookingController.js`, `frontend/src/pages/Legal.jsx`, `frontend/src/pages/Signup.jsx`, `frontend/src/components/CookieBanner.jsx`, `frontend/src/pages/Dashboard.jsx`

### ADR-022 — Phase 8 testing architecture, coverage gate, and zero-retry flake policy
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** Phase 8 (`P8-01`–`P8-07`) requires backend integration/concurrency/security tests, frontend unit tests, Playwright E2E critical-path tests, a GitHub Actions CI pipeline, and an explicit coverage/flake policy without bloating dependencies.
- **Decision:**
  1. **Zero-Dependency Test Runners:** Use Node 22 built-in `node:test` (`node --test`) + native `fetch` against `app.listen(0)` for backend integration, concurrency, and RBAC matrix suites (`Backend/tests/*.test.js`), plus `node --test` on `frontend/tests/*.test.mjs` for pure frontend utility unit tests, and the existing `@playwright/test` (`1.66.0`) in `frontend/` for E2E critical paths, alongside `pytest` (`tests/*.py`).
  2. **CI Database Isolation:** Use a `mongo:7` service container in `.github/workflows/ci.yml` (matching `docker-compose.yml`) rather than adding `mongodb-memory-server`.
  3. **Coverage & Flake Policy (`P8-07`):** Enforce `--experimental-test-coverage --test-coverage-lines=60` in `Backend/package.json` (`test:coverage`), keep `retries: 0` in `frontend/playwright.config.js` so flakes cannot be hidden by automatic retries, and quarantine any flaky test only with a tracked fix issue.
- **Consequences:** All test suites run deterministically with zero new npm packages; local E2E uses system Chrome (`channel: 'chrome'`) while CI uses Playwright Chromium.
- **Files:** `Backend/package.json`, `Backend/tests/concurrency.test.js`, `Backend/tests/rbacMatrix.test.js`, `frontend/package.json`, `frontend/playwright.config.js`, `frontend/e2e/critical-paths.spec.js`, `frontend/tests/utils.test.mjs`, `.github/workflows/ci.yml`

### ADR-023 — Phase 9 deployment, pooling, observability, and CD release gates
- **Date:** 2026-12-12
- **Status:** Accepted (live cloud provisioning, DNS records, and Atlas backup drill required before public traffic)
- **Context:** Phase 9 (`P9-01`–`P9-10`) requires containerized/managed hosting artifacts, bounded MongoDB connection pooling, graceful shutdown, request latency/error observability with alert hooks, staging/production CD separation, and operational runbooks.
- **Decision:**
  1. **Containers & Static CDN Hosting (`P9-02`, `P9-03`):** Package Backend in `Backend/Dockerfile` (Node 22 Alpine, non-root `node`, `/api/health` healthcheck) and Frontend in `frontend/Dockerfile` + `nginx.conf` + `vercel.json` (SPA fallback, immutable `/assets/*` caching, `no-cache` on `index.html`, security headers).
  2. **DB Pooling & Graceful Shutdown (`P9-02`, `P9-04`):** Bound Mongoose pool/timeouts via env in `Backend/config/db.js`, support `TRUST_PROXY` in `Backend/server.js`, and drain HTTP + close MongoDB on `SIGINT`/`SIGTERM` with a 10-second force-exit guard.
  3. **Zero-Dependency Observability (`P9-05`):** Add `Backend/services/observabilityService.js` for rolling request/error/p95-latency metrics exposed on `/api/health` and throttled `ALERT_WEBHOOK_URL` notifications on unhandled `500`s and startup failures.
  4. **CD Release Gate (`P9-08`):** Add `.github/workflows/deploy.yml` separating `main` -> `staging` from `v*.*.*` tag -> `production` (`environment: production` manual approval + health smoke check).
- **Consequences:** All deployment artifacts and runbooks are versioned in-repo; actual Atlas cluster creation, live Razorpay cutover, SPF/DKIM/DMARC DNS records, and live restore drill stay gated in `implementation_plan.md §9` before opening public signups.
- **Files:** `Backend/Dockerfile`, `Backend/.dockerignore`, `Backend/config/db.js`, `Backend/server.js`, `Backend/services/observabilityService.js`, `Backend/middleware/requestIdMiddleware.js`, `Backend/middleware/errorMiddleware.js`, `Backend/.env.example`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/vercel.json`, `.github/workflows/deploy.yml`, `Document/deployment_operations.md`

### ADR-024 — Phase 11 growth modules: real-spend loyalty, moderated reviews, corporate B2B, campaigns, transfers, telemetry, and PWA drafts
- **Date:** 2026-12-12
- **Status:** Accepted
- **Context:** Phase 11 adds post-launch growth features without compromising the launch-gate invariants (no fake labels, server-authoritative money/discounts, RBAC + AuditLog on admin actions, zero new npm packages).
- **Decision:**
  1. **Real-Spend Loyalty (`loyaltyService.js`):** Compute `Bronze`/`Silver`/`Gold`/`Platinum` tiers dynamically from net settled `Payment` spend and `Completed` bookings (`GET /api/growth/loyalty/me`) and display live progress on `Dashboard.jsx`.
  2. **Moderated Reviews & Corporate B2B:** Customer reviews require an owned `Completed` booking (`Review` unique per booking, default `'Pending'`) before public listing (`GET /api/growth/reviews`); corporate GSTIN accounts require admin approval (`PATCH /api/growth/admin/corporate/:id`).
  3. **Campaigns, Branch Transfers & Telemetry:** Campaigns/referrals validate expiry, usage cap, min-spend, and max-discount server-side; completed `BranchTransfer` updates `Vehicle.location` & `locations[]`; `VehicleTelemetry` stores bounded GPS/odometer/SOC snapshots.
  4. **PWA & Offline Drafts:** Add `frontend/public/manifest.webmanifest` + `frontend/src/utils/offlineDrafts.js` without third-party PWA build plugins.
- **Files:** `Backend/models/Review.js`, `Backend/models/CorporateAccount.js`, `Backend/models/Campaign.js`, `Backend/models/BranchTransfer.js`, `Backend/models/VehicleTelemetry.js`, `Backend/models/AuditLog.js`, `Backend/services/loyaltyService.js`, `Backend/validators/growthSchemas.js`, `Backend/controllers/growthController.js`, `Backend/routes/growthRoutes.js`, `Backend/server.js`, `frontend/public/manifest.webmanifest`, `frontend/index.html`, `frontend/src/utils/offlineDrafts.js`, `frontend/src/pages/Dashboard.jsx`

### ADR-025 — Indian vehicle brand/model catalog API and GPS-enabled rental hubs
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Fleet creation used free-text inputs for Brand, Model, Category, and Hub Location, causing category/location drift across `Fleet.jsx`, `Cars.jsx`, and `Booking.jsx`.
- **Decision:**
  1. **Indian Vehicle Catalog (`indianVehicleCatalogService.js`):** Provide `GET /api/vehicles/catalog/brands` and `GET /api/vehicles/catalog/models?brand=...` backed by a curated Indian fleet catalog (with NHTSA vPIC fallback) so `Fleet.jsx` cascades Brand -> Model and auto-fills `category`, `seats`, `fuelType`, and `transmission`, while retaining an `"Other (Custom)"` fallback for legacy vehicles.
  2. **Hubs & Map Geocoding (`Hub.js`, `hubController.js`, `hubRoutes.js`):** Store active rental hubs with GPS coordinates (`lat`, `lng`), auto-seed the 3 default branches when empty, proxy OpenStreetMap Nominatim India lookups via `GET /api/hubs/geocode` (admin-only), and sync active hubs across `Hubs.jsx`, `Fleet.jsx`, `Booking.jsx`, and `Cars.jsx`.
- **Consequences:** Zero new npm dependencies; admin and public flows stay synchronized without hardcoded client branch lists.
- **Files:** `Backend/models/Hub.js`, `Backend/services/indianVehicleCatalogService.js`, `Backend/validators/hubSchemas.js`, `Backend/controllers/hubController.js`, `Backend/routes/hubRoutes.js`, `Backend/controllers/vehicleController.js`, `Backend/routes/vehicleRoutes.js`, `Backend/server.js`, `frontend/src/pages/admin/Hubs.jsx`, `frontend/src/pages/admin/Fleet.jsx`, `frontend/src/pages/Booking.jsx`, `frontend/src/pages/Cars.jsx`

### ADR-026 — Admin-issued loyalty cards with per-reward rules and atomic reservation
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Real-spend loyalty tiers (`Bronze`/`Silver`/`Gold`/`Platinum`) and generic campaigns lacked admin card issuing/management UI, per-user card assignment, per-reward rules (min tier, min days, min spend, category restrictions, complimentary add-ons), and atomic reservation/release on booking cancellation or hold expiry.
- **Decision:**
  1. **LoyaltyCard & LoyaltyRedemption Models:** Support `percent`, `flat`, and `free_addon` rewards with server-enforced `assignedUser`, `minTier`, `minSpendInr`, `minDays`, `allowedCategories`, `maxUsesTotal`, `maxUsesPerUser`, `startsAt`, `expiresAt`, and `Active`/`Paused`/`Revoked` lifecycle.
  2. **Atomic Reservation & Auto-Release:** `createBooking` atomically increments `usedCount` and creates a `LoyaltyRedemption` (`Reserved`), payment confirmation marks it `Redeemed`, and booking cancellation or hold expiry marks it `Released` and decrements `usedCount`.
  3. **Admin Console & Customer Wallet:** Expose `/admin/loyalty` (`Loyalty.jsx`) for issuing/pausing/revoking cards and viewing member tiers/redemptions, and surface eligible cards in `Dashboard.jsx` and `Booking.jsx`.
- **Files:** `Backend/models/LoyaltyCard.js`, `Backend/models/LoyaltyRedemption.js`, `Backend/models/Booking.js`, `Backend/models/AuditLog.js`, `Backend/services/loyaltyService.js`, `Backend/services/holdExpiryService.js`, `Backend/controllers/bookingController.js`, `Backend/controllers/paymentController.js`, `Backend/controllers/growthController.js`, `Backend/validators/growthSchemas.js`, `Backend/routes/growthRoutes.js`, `frontend/src/pages/admin/Loyalty.jsx`, `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/Booking.jsx`

### ADR-027 — Upfront deposit checkout, configurable mileage rules, post-trip settlement, and customer trip telemetry
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Checkout previously billed only `rentalTotal` without collecting the refundable `securityDeposit`, mileage allowance was a static 250 km/day without extra-km rates or duration tiers, and post-trip extra-km/FASTag charges lacked an inspection checklist, customer due-payment flow, and 7-day auto-deduction/refund rules.
- **Decision:**
  1. **Configurable Mileage & Terms:** `Vehicle` supports `extraKmChargeInr` and duration-based `mileageRules[]`, computed authoritatively via `resolveAllowedKmForBooking` and disclosed alongside FASTag/toll terms in `Booking.jsx`.
  2. **Deposit Checkout & `settlement_due` Payments:** `createPaymentOrder` (`purpose: 'booking'`) collects `grandTotalWithDeposit` (`rentalTotal + securityDeposit`). Post-trip extra-km, FASTag/tolls, fuel, late, and damage fees are billed via `purpose: 'settlement_due'` (never double-charging the booking amount).
  3. **7-Day Window & Auto-Deduction (`depositSettlementService.js`, `holdExpiryService.js`):** When inspection passes and pending charges are paid, the full deposit refund is initiated; if unpaid after 7 days (`dueDeadlineAt`), `processOverdueSettlements` deducts dues from `depositHeld` and refunds the remainder.
  4. **Customer-Only GPS & Hub View:** `GET /api/bookings/:id/telemetry` returns pickup/dropoff `Hub` coordinates and (only when `status === 'Active'`) latest `VehicleTelemetry`, surfaced in `MyBookings.jsx`.
- **Files:** `Backend/models/Vehicle.js`, `Backend/models/Booking.js`, `Backend/models/Payment.js`, `Backend/services/pricingService.js`, `Backend/services/depositSettlementService.js`, `Backend/services/holdExpiryService.js`, `Backend/controllers/paymentController.js`, `Backend/controllers/adminController.js`, `Backend/controllers/bookingController.js`, `frontend/src/pages/admin/Fleet.jsx`, `frontend/src/pages/admin/Bookings.jsx`, `frontend/src/pages/Booking.jsx`, `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/MyBookings.jsx`

### ADR-028 — Automated Indian KYC document format, duplicate hash, provider hook, and pickup eligibility
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** KYC submissions previously accepted arbitrary document strings without format checks, duplicate detection across accounts, external registry integration hooks, or pickup handover eligibility checks.
- **Decision:**
  1. **Format & Duplicate Hash (`kycService.js`, `KycDocument.js`):** Validate Indian RTO Driving License (`SSRRYYYYNNNNNNN`) and Indian Govt ID formats (PAN, Passport, 12-digit Aadhaar, Voter ID), store HMAC-SHA256 `documentNumberHash` to block cross-account reuse (`409 DUPLICATE_KYC_DOCUMENT`), and record `verificationChecks` flags.
  2. **Provider Hook & Pickup Enforcement:** Support optional `KYC_PROVIDER_URL` / `KYC_PROVIDER_API_KEY` verification on upload, expose `dlStatus` on `GET /api/kyc/me` and `Booking.jsx`, and check `checkDriverLicenseEligibility` when transitioning a booking to `Active` (hard-enforced when `REQUIRE_VERIFIED_DL_AT_PICKUP=true`, warning surfaced otherwise).
- **Files:** `Backend/models/KycDocument.js`, `Backend/services/kycService.js`, `Backend/controllers/kycController.js`, `Backend/controllers/bookingController.js`, `frontend/src/pages/Booking.jsx`, `frontend/src/pages/admin/Kyc.jsx`, `Backend/tests/phase11KycVerification.test.js`

### ADR-029 — Transactional Email Alerts & Idempotent 24h Return Reminders (SMS Skipped)
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** `emailService.js` previously handled only email verification and password resets, with no lifecycle alerts for bookings, cancellations, return reminders, post-trip settlements, or deposit refunds; SMS integration is intentionally skipped per product decision.
- **Decision:**
  1. **Lifecycle Email Templates (`emailService.js`):** Add INR-formatted confirmation, cancellation, 24h return reminder, post-trip settlement summary, and deposit refund emails, delivered via SMTP when `SMTP_HOST` is configured or logged in dev/test mode.
  2. **Idempotency & Scheduler (`Booking.alerts`, `holdExpiryService.js`):** Track `confirmationSentAt`, `returnReminderSentAt`, `cancellationSentAt`, `settlementSentAt`, and `depositRefundSentAt` on `Booking.alerts` so `sendUpcomingReturnReminders()` and controller hooks never send duplicate alerts.
- **Files:** `Backend/models/Booking.js`, `Backend/services/emailService.js`, `Backend/services/holdExpiryService.js`, `Backend/services/depositSettlementService.js`, `Backend/controllers/paymentController.js`, `Backend/controllers/bookingController.js`, `Backend/controllers/adminController.js`, `Backend/tests/phase11EmailAlerts.test.js`

### ADR-030 — Dynamic Pricing Engine with Hub-Wise Surge, Guardrails, and Live Simulator
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Vehicle rates were previously static (`Vehicle.pricePerDay`), with no support for hub-wise surge, weekend peaks, seasonal windows, long-trip discounts, or demand utilization pricing.
- **Decision:**
  1. **PricingRule & Guardrails (`PricingRule.js`, `pricingService.js`):** Evaluate active `weekend`, `seasonal`, `duration`, `demand`, and `hub` rules server-side, clamping net multipliers to `[0.75x, 1.50x]` and snapshotting `baseDailyRate`, `dynamicMultiplier`, `dynamicAdjustmentAmount`, and `dynamicAdjustments[]` onto `Booking.priceBreakdown`.
  2. **Admin Console & Customer Transparency:** Expose `/api/admin/pricing/rules` CRUD and `/admin/pricing` (`Pricing.jsx`) with hub-wise targeting and a live quote simulator, and surface dynamic rate breakdowns in `Booking.jsx` and `Cars.jsx`.
- **Files:** `Backend/models/PricingRule.js`, `Backend/models/Booking.js`, `Backend/models/AuditLog.js`, `Backend/validators/pricingSchemas.js`, `Backend/controllers/pricingController.js`, `Backend/routes/adminRoutes.js`, `Backend/services/pricingService.js`, `Backend/controllers/bookingController.js`, `Backend/controllers/vehicleController.js`, `frontend/src/pages/admin/Pricing.jsx`, `frontend/src/pages/Booking.jsx`, `frontend/src/pages/Cars.jsx`

### ADR-031 — QC Baseline Photos, Mandatory Damage Photo Proof, and Next-Customer Baseline Rollover
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Post-trip `damageFee` previously had no walk-around photo baseline, no mandatory image evidence check, and no mechanism to update the vehicle's condition baseline for the next renter.
- **Decision:**
  1. **Vehicle QC Baseline (`Vehicle.qcBaselinePhotos`):** Admin uploads labeled walk-around photos (`Front`, `Rear`, `Left Side`, `Right Side`, `Interior`, `Dashboard`) in `Fleet.jsx`.
  2. **Return QC & Photo-Required Guard (`DamageReport.js`, `damageReportController.js`, `adminController.js`):** Admin marks each angle `Passed` or `Failed` (requiring an uploaded current photo, reason, and repair cost) and can add `otherDamages` for unlabeled areas. Both `submitAdminDamageReport` and `settleAdminBooking` reject any damage charge without uploaded photo evidence (`400 DAMAGE_PHOTO_REQUIRED`).
  3. **Baseline Rollover & Invoice Evidence:** Newly uploaded return damage photos automatically update `Vehicle.qcBaselinePhotos` for the next customer, and `damageItems` are rendered on `Invoice.jsx`, HTML invoices, `Dashboard.jsx`, and `MyBookings.jsx`.
- **Files:** `Backend/models/DamageReport.js`, `Backend/models/Vehicle.js`, `Backend/models/Booking.js`, `Backend/models/AuditLog.js`, `Backend/validators/damageSchemas.js`, `Backend/controllers/damageReportController.js`, `Backend/controllers/adminController.js`, `Backend/services/invoiceService.js`, `Backend/controllers/paymentController.js`, `frontend/src/pages/admin/Fleet.jsx`, `frontend/src/pages/admin/Bookings.jsx`, `frontend/src/pages/Invoice.jsx`, `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/MyBookings.jsx`

### ADR-032 — Deposit-First Booking (Split Payment) & Pickup Handover Balance Guard
- **Date:** 2026-12-13
- **Status:** Accepted
- **Context:** Customers previously had to pay `rentalTotal + securityDeposit` together upfront (`full`), with no option to lock a vehicle by paying only the deposit online and settling the rental balance at pickup.
- **Decision:**
  1. **Split Payment Plan (`Booking.paymentPlan`, `pricingService.js`):** Support `'full'` and `'deposit_first'`. Under `'deposit_first'`, initial checkout bills `upfrontPayableInr` (the security deposit, or min ₹1,000 if deposit is ₹0), marking `paymentStatus: 'PartiallyPaid'` and `balancePaymentStatus: 'DueAtPickup'` on capture.
  2. **Pickup Balance & Handover Guard (`paymentController.js`, `adminController.js`, `bookingController.js`):** Customers can pay `remainingRentalBalanceInr` online via `purpose: 'pickup_balance'`, or admins can record hub collection (`POST /api/admin/bookings/:id/collect-balance`). Transitioning to `'Active'` is blocked (`400 PICKUP_BALANCE_DUE`) while `balancePaymentStatus === 'DueAtPickup'`.
- **Files:** `Backend/models/Booking.js`, `Backend/models/Payment.js`, `Backend/validators/bookingSchemas.js`, `Backend/validators/paymentSchemas.js`, `Backend/validators/adminSchemas.js`, `Backend/services/pricingService.js`, `Backend/controllers/bookingController.js`, `Backend/controllers/paymentController.js`, `Backend/controllers/adminController.js`, `Backend/routes/adminRoutes.js`, `frontend/src/pages/Booking.jsx`, `frontend/src/components/PaymentStep.jsx`, `frontend/src/pages/MyBookings.jsx`, `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/admin/Bookings.jsx`

---

## 3. Open questions

| # | Question | Blocks | Owner |
| :-- | :-- | :-- | :-- |
| Q1 | Which payment gateway for INR, and who completes merchant KYC? | Phase 3 (Razorpay test-mode chosen in ADR-018; merchant KYC required before live mode in Phase 9) | Product owner |
| Q2 | Cancellation window, refund tiers, and deposit model? | Phase 2–3, Phase 7 (engineering defaults accepted in ADR-017; legal review pending Phase 7) | Product owner + legal |
| Q3 | Which KYC documents, and for how long are they retained? | Phase 4, 7 | Product + legal |
| Q4 | Transactional email/SMS provider and sender domain? | Phase 1 (provider decided in ADR-015; sender domain for Phase 9) | Product owner |
| Q5 | Hosting targets for backend, frontend, and database? | Phase 9 | Engineering |
| Q6 | Legal entity name, address, GSTIN, grievance officer? | Phase 7 | Business |
| Q7 | Is the fleet owned/managed, or peer-to-peer? | Phase 7, 10 | Business |
| Q8 | Minimum age and license tenure policy? | Phase 1, 7 | Business |
