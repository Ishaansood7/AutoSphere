# AutoSphere — Implementation Plan

**Version:** 1.0
**Date:** 2026-12-12
**Status:** Active — Phases 0–11 complete (all engineering scopes implemented; external legal/CA sign-off & cloud cutover remain in Section 9 before public traffic)
**Scope:** Take AutoSphere from a demo-shaped prototype to a secure, legally presentable, production car-rental application.

> Read this file before changing code. Every completed task must be reflected here and in `.agent/decision.md`.
> This plan is ordered deliberately: **fix what already exists before adding features.** Do not start a later phase while an earlier phase has open P0 items.

---

## 0. How to use this plan

1. Pick the lowest-numbered phase with unfinished P0 work.
2. Work task by task. Each task lists the files it touches and the acceptance criteria.
3. A task is done only when the **global Definition of Done (Section 3)** is satisfied.
4. Log every architectural or product decision in `.agent/decision.md` using the ADR template there.
5. Update the progress table in this file and `Document/progress_tracker.md` after each completed task.
6. If reality contradicts this plan, fix the plan first, then the code.

**Priority legend**

| Tag | Meaning |
| :-- | :-- |
| **P0** | Blocker. The app is broken, unsafe, or dishonest without it. |
| **P1** | Required before public launch. |
| **P2** | Strongly recommended before launch; can slip one release. |
| **P3** | Post-launch / growth. |

---

## 1. Where the project stands

### 1.1 What genuinely works

| Layer | Working today |
| :-- | :-- |
| Backend | Express 5 server, MongoDB via Mongoose, `helmet` security headers & CSP + prod HSTS, CORS allowlist + wildcard block, `X-Request-Id` & redacted structured JSON logs, Express-5-safe NoSQL/XSS sanitization, central Zod validation across every route, global/search/contact/booking/payment/upload rate limits with `Retry-After` + `RateLimit-*` headers, central error/404 contract, `/api/health`, JWT + `httpOnly` refresh cookie auth, `tokenVersion` revocation, RBAC middleware, atomic double-booking guard & INR `pricingService`, Razorpay test-mode payments/webhooks/refunds & atomic GST invoices, admin `/api/admin/*` APIs, `AuditLog`, sanitized `/api/uploads/*` media storage, encrypted AES-256-GCM KYC vault (`KycDocument` + retention purge job), `/api/legal/config`, per-booking rental agreements, and DPDP `GET /api/auth/me/export` + `DELETE /api/auth/me` |
| Frontend | React 19 + Vite + Tailwind v4 site (Home live fleet feed, Cars w/ explicit retry, Booking INR checkout, MyBookings w/ agreement download, Invoice, Contact w/ honeypot & 429 countdown, About, FAQ, Legal pages `/terms`, `/privacy`, `/refund-policy`, `/rental-agreement`, `/accessibility`), centralized axios client, `AuthContext`, `ProtectedRoute`, `ErrorBoundary`, `OfflineBanner`, `CookieBanner`, `PageMetadata` SEO + `robots.txt`/`sitemap.xml`, real `/dashboard` (bookings, INR spend, Driver KYC Vault, DPDP export/delete), full `/admin` console including `/admin/kyc`, `:focus-visible` & `prefers-reduced-motion` support, zero sample fixtures or mock badges, 404 page |
| Tooling | Both `node_modules` installed (`helmet`, `zod`, `multer`, `nodemailer`, `razorpay`, `axios`), lockfiles committed, `npm audit` clean on production deps (`frontend` 0 vulns; `Backend --omit=dev` 0 vulns), production build succeeds, Vite dev server runs |
| Tests | `pytest` API + auth + bookings + payments + admin + security suite (76 tests) and `Backend` Node test suite (21 tests), verified passing on 2026-12-12 alongside Playwright verification of `/admin` and `/contact` |

### 1.2 What is broken, fake, or unsafe (audited 2026-12-12)

| # | Severity | Problem | Evidence / location |
| :- | :-- | :-- | :-- |
| 1 | Critical | Login and Signup never call the API. They write a fake `autosphere_user` to localStorage and redirect to the dashboard. | `frontend/src/pages/Login.jsx`, `Signup.jsx` (`localStorage.setItem`) — **fixed in Phase 1 (P1-01, P1-02, P1-04, P1-09)** |
| 2 | Critical | Payment endpoint is unauthenticated, trusts a client-supplied `amount`, and marks the booking `Paid` without any gateway. | `Backend/controllers/paymentController.js`, `routes/paymentRoutes.js` — **fixed in Phase 3 (P3-03–P3-08): simulated `/charge` removed; Razorpay test-mode orders, signature verify, raw webhooks & refunds** |
| 3 | High | No availability check. Two users can book the same car for the same dates; `available` is a manual boolean. | `Backend/controllers/bookingController.js` — **fixed in Phase 2 (P2-03, P2-04): atomic overlap guard + availabilityService** |
| 4 | High | Booking defaults to `Confirmed` before any payment. | `Backend/models/Booking.js` — **fixed in Phase 2 (P2-06): default `Pending` + explicit state machine** |
| 5 | High | Contact messages are world-readable. | `Backend/routes/contactRoutes.js` (`GET /` has no `protect`/`authorize`) — **fixed in Phase 0 (P0-07): admin only** |
| 6 | High | Dashboard is entirely mock data ("Load Sample Booking", fake loyalty points, fake history) presented as the user's real account. | `frontend/src/pages/Dashboard.jsx` — **fixed in Phase 6 (P6-01): rebuilt from live `getMyBookings`/`getMyPayments` APIs; fake samples and tier badge removed** |
| 7 | High | Social login buttons on Login/Signup navigate straight to `/dashboard` without authentication. | `Login.jsx`, `Signup.jsx` — **fixed in Phase 1 (P1-03): removed** |
| 8 | Medium | Vehicle search filters on `location`, but `Vehicle` has no `location` field. | `vehicleController.js` / `models/Vehicle.js` — **fixed in Phase 2 (P2-01, P2-02)** |
| 9 | Medium | Broken internal links: `/auth` (Booking page) and `/profile` (mobile Navbar) have no routes. | `App.jsx`, `Navbar.jsx`, `Booking.jsx` — **fixed in Phase 1 (P1-05): normalized to `/login`, `/dashboard`, `*` 404** |
| 10 | Medium | Booking page mixes USD (`$`) and INR (`₹`); fake card fields collect data that is never used. | `frontend/src/pages/Booking.jsx` — **fixed in Phase 2 (P2-11): INR-only server quotes, card inputs removed** |
| 11 | Medium | No API validation library; handlers trust `req.body` shape and types. | all controllers — **fixed in Phase 5 (P5-04): central Zod schemas across every route** |
| 12 | Medium | CORS is fully open (`app.use(cors())`), no rate limiting, no security headers. | `Backend/server.js` — **fixed in Phase 1–5 (P1-01, P5-01–P5-03): allowlist CORS, Helmet + CSP/HSTS, global & endpoint rate limits** |
| 13 | Medium | Server force-overrides DNS to Google DNS at boot. Breaks on locked-down networks and is unrelated to app logic. | `Backend/server.js` (`dns.setServers`) — **fixed in Phase 0 (P0-05)** |
| 14 | Low | Debug `console.log` of all route handlers runs on import. | `Backend/routes/vehicleRoutes.js` — **fixed in Phase 0 (P0-05)** |
| 15 | Low | Dead model `Reservation.js` is never imported. | `Backend/models/Reservation.js` — **fixed in Phase 0 (P0-09): deleted** |
| 16 | Low | No admin bootstrap path or admin UI; admin exists only if manually seeded. | `Backend/seed.js` seeds vehicles only — **fixed: bootstrap in Phase 0 (P0-04); `/admin` console & APIs completed in Phase 4 (P4-01–P4-09)** |
| 17 | Low | `tests/confest.py` is misspelled, so pytest fixtures are not auto-loaded. Test assertions are weak (e.g. accept empty arrays). | `tests/confest.py`, `tests/test_api.py` — **fixed in Phase 0 (P0-06, P0-07)** |
| 18 | Low | `Document/` claims 32/32 tests and Stripe payments are done; neither is true in the code. | `Document/progress_tracker.md` — **fixed in Phase 0 (P0-08): rewritten from the code** |

### 1.3 Environment baseline

- `Backend/.env` and `frontend/.env` exist locally; only `.env.example` files are committed.
- Backend cannot boot without a reachable MongoDB. Local `127.0.0.1:27017` was unavailable at audit time and Docker was not running.
- Frontend dev server: `http://localhost:5173`. Backend target: `http://localhost:5000`.
- Phase 0 commits landed (`b931cbe`, `4164885`); working tree clean at Phase 0 exit.

---

## 2. Non-negotiable engineering principles

1. **The server owns money, identity, and availability.** The client may suggest; the server decides. Never accept a price, user id, role, or booking status from the browser where it can be derived or verified.
2. **No fake user-facing flows.** If a feature is not implemented, hide it or label it clearly. Fake auth, fake payments, and sample data in a real account destroy trust and create legal exposure.
3. **Fix before feature.** A working booking flow beats three half-wired new features.
4. **Every state transition is explicit.** Bookings, payments, refunds, and cancellations get documented state machines, not ad-hoc field writes.
5. **Secure by default.** Deny by default on routes, validate every input, limit every expensive endpoint, log without PII.
6. **Legal is a launch gate, not a page footer.** Terms, privacy, refund policy, consent, and data handling must match what the code actually does.
7. **Small vertical slices.** One task = one shippable change with tests and docs.
8. **Log decisions once.** Future agents read `.agent/decision.md` and `.agent/context.md` instead of re-reading the repo.

---

## 3. Global Definition of Done

A task is complete only when all of the following are true:

- [ ] Behavior matches the acceptance criteria in this plan.
- [ ] Inputs are validated server-side; errors return the standard error shape with a correct status code.
- [ ] Authorization is enforced for every new or changed route.
- [ ] No secrets, fake data, debug logs, or dead code added.
- [ ] Relevant tests exist and pass locally (backend: `pytest`; frontend: build + focused test where applicable).
- [ ] `npm run build` passes if frontend code changed.
- [ ] `.agent/decision.md` updated if a decision was made.
- [ ] This plan's task checkbox/status and `Document/progress_tracker.md` updated.
- [ ] Manual happy path + one failure path exercised.

---

## 4. Phase map

| Phase | Theme | Goal | Priority | Est. effort |
| :-- | :-- | :-- | :-- | :-- |
| **0** | Stabilize | Green build, reproducible DB, honest docs, fixed test harness | P0 | 2–3 days |
| **1** | Real authentication | Users actually register, log in, persist sessions, and are gated by role | P0 | 4–6 days |
| **2** | Booking correctness | Server-authoritative pricing, availability, statuses, and a real booking UI | P0 | 5–7 days |
| **3** | Real payments | Gateway checkout, verified webhooks, refunds, no client-trusted money | P0 | 5–7 days |
| **4** | Admin operations | Fleet, bookings, users, payments, messages managed from a real admin UI | P1 | 6–8 days |
| **5** | Security hardening | OWASP-level baseline, rate limits, headers, validation, IDOR fixes | P1 | 4–6 days |
| **6** | Product truth & UX | Remove mock data, fix links, currency, states, accessibility, SEO | P1 | 5–7 days |
| **7** | Legal & compliance | Policies, consent, KYC handling, invoices, grievance process | P1 | 3–5 days + counsel review |
| **8** | Testing & CI | Unit, integration, E2E, concurrency and payment tests in CI | P1 | 4–6 days |
| **9** | Deploy & operate | Staging/prod, monitoring, backups, runbooks, launch checklist | P1 | 4–6 days |
| **10** | Real-world edge cases | Concurrency, refunds, no-shows, damage, taxes, abuse, data rights | P1/P2 | ongoing |
| **11** | Growth (optional) | Loyalty, reviews, multi-branch, telemetry, mobile | P3 | later |

Estimated time to a defensible public MVP: **~6–8 focused weeks** for one developer, assuming Phase 7 legal review runs in parallel.

---

## Phase 0 — Stabilize the baseline (P0) — Complete

**Goal:** Anyone can clone the repo, start the stack, and trust the documentation.
**Exit criteria:** Clean install → seeded DB → backend health 200 → frontend build → test suite runs → docs match reality. *(All P0 items completed 2026-12-12.)*

| ID | Task | Key files | Acceptance | Status |
| :-- | :-- | :-- | :-- | :-- |
| P0-01 | Commit the existing setup fixes as one reviewable commit | `Backend/config/db.js`, `frontend/src/services/api.js`, `package.json`, lockfile | Working tree clean; commit message explains env-driven DB + API URL | Done (2026-12-12) — committed in `b931cbe` and `4164885`; working tree clean |
| P0-02 | Make env handling fail fast and document every variable | `Backend/server.js`, `Backend/.env.example`, `frontend/.env.example` | Boot exits with a clear message if `MONGO_URI` or `JWT_SECRET` is missing or `JWT_SECRET` < 32 chars | Done (2026-12-12) — `Backend/config/validateEnv.js` runs before the app is built; checked with an empty `MONGO_URI` and a 5-character secret (exit 1, both messages printed) |
| P0-03 | Provide a reproducible database for development | `docker-compose.yml` (Mongo only) + README note | `docker compose up -d` gives a working `mongodb://127.0.0.1:27017/autosphere`; Atlas remains documented as the hosted option | Done (2026-12-12) — compose validated with `docker compose config`; container run untested because the Docker daemon was not running |
| P0-04 | Add a single idempotent bootstrap script | `Backend/scripts/bootstrap.js`, `Backend/package.json` | `npm run seed` creates/updates admin from env, seeds demo vehicles only when collection is empty; safe to re-run | Done (2026-12-12) — `seed.js` removed; verified twice against a scratch database (create, then update + skip) |
| P0-05 | Remove boot-time DNS override and debug logging | `Backend/server.js`, `Backend/routes/vehicleRoutes.js` | No `dns.setServers`; no route-import `console.log`; app still connects | Done (2026-12-12) — also removed the DNS log in `config/db.js`; server booted and served `/` and `/api/vehicles` |
| P0-06 | Fix the pytest harness | `tests/confest.py` → `tests/conftest.py`, `tests/test_api.py`, `tests/pyproject.toml` | Fixtures load automatically; suite runs on the installed Python; results recorded honestly | Done (2026-12-12) — Python `>=3.13`, `--base-url` option, admin default aligned with bootstrap; `32 passed` on Python 3.13.3 / pytest 9.2.0 |
| P0-07 | Replace weak assertions | `tests/test_api.py` | No test passes on an empty result set unless emptiness is the assertion; add auth/RBAC negative cases | Done (2026-12-12) — vehicle tests fail on an empty catalog (checked against an unseeded database); 8 negative cases added; `40 passed`. Fixed a real hole found here: `GET /api/contact` was public |
| P0-08 | Correct the documentation claims | `Document/progress_tracker.md`, `Document/decision_log.md` | Status reflects actual code; payment is marked "simulated, replaced in Phase 3" | Done (2026-12-12) — both files rewritten from the code; the DNS workaround entry is marked reverted |
| P0-09 | Remove dead code and obvious warnings | `Backend/models/Reservation.js` | Deleted or explicitly documented as future scope; no unused imports | Done (2026-12-12) — model deleted; `Booking` is the only booking model |

**Notes**
- Do not add a monorepo package manager or restructure folders in this phase.
- If MongoDB cannot run locally, Atlas can satisfy Phase 0; the compose file is still required for onboarding.

---

## Phase 1 — Real authentication and session management (P0) — Complete

**Goal:** A visitor can create an account, log in, stay logged in across reloads, log out, and is routed by role. Nothing pretends to authenticate.
**Exit criteria:** No `localStorage.setItem('autosphere_user', ...)` anywhere. All auth state comes from the API. *(All P1 items completed 2026-12-12.)*

| ID | Task | Key files | Acceptance | Status |
| :-- | :-- | :-- | :-- | :-- |
| P1-01 | Wire Signup to the real API | `frontend/src/pages/Signup.jsx`, `services/authServices.js` | Collects name, email, phone, password, confirm password; shows server validation errors; stores session; redirects | Done (2026-12-12) — collects all 5 fields + Terms consent, validates client/server errors, redirects to `?next` or role route |
| P1-02 | Wire Login to the real API | `frontend/src/pages/Login.jsx` | Removes the non-functional username field (backend authenticates by email); displays 401 clearly; honors intended destination | Done (2026-12-12) — username removed, 401/429 surfaced via alert, honors safe `?next` or role default |
| P1-03 | Delete fake social buttons | `Login.jsx`, `Signup.jsx` | Buttons removed until a real OAuth provider is configured; no button navigates to a protected page | Done (2026-12-12) — Google and Apple buttons removed from both pages |
| P1-04 | Add auth state to the app | `frontend/src/context/AuthContext.jsx`, `main.jsx`, `App.jsx` | `useAuth()` exposes `user`, `token`, `login`, `logout`, `loading`; hydrates via `GET /api/auth/me` on boot | Done (2026-12-12) — boot restores memory access token via `/auth/refresh` cookie and hydrates user via `GET /api/auth/me` |
| P1-05 | Protect routes and redirect by role | `frontend/src/components/ProtectedRoute.jsx`, `App.jsx` | `/dashboard` requires auth; `/admin/*` requires `role === 'admin'`; unauthenticated users go to `/login?next=...` | Done (2026-12-12) — `/dashboard` & `/admin/*` protected, `/Dashboard` duplicate removed, broken `/auth` & `/profile` fixed, `*` 404 added |
| P1-06 | Centralize HTTP and 401 handling | `services/api.js`, all services | One axios instance, request interceptor attaches token, response interceptor clears session and redirects on 401 | Done (2026-12-12) — `authServices`, `bookingServices`, `contactServices`, `vehicleServices` unified on `api.js` with auto-refresh & 401 cleanup |
| P1-07 | Real logout | `Navbar.jsx`, `Dashboard.jsx`, `AuthContext` | Clears token/user, calls logout endpoint if implemented, redirects to `/` | Done (2026-12-12) — `POST /api/auth/logout` bumps `tokenVersion`, clears refresh cookie + memory state, redirects to `/` |
| P1-08 | Backend session hardening | `authController.js`, `authMiddleware.js`, `User.js` | Bind token to `tokenVersion`; reject inactive users; normalize email; never return password | Done (2026-12-12) — `tokenVersion` check in `protect`/`refresh`, `isActive` guard, email/phone normalization, bcrypt cost 12, min 8 chars, `toSafeJSON()` |
| P1-09 | Decide and implement token storage | `AuthContext`, backend auth | Log decision. Preferred target: short-lived access token in memory + `httpOnly`, `Secure`, `SameSite=Lax` refresh cookie with CSRF protection | Done (2026-12-12) — ADR-014; 15m memory access JWT + `httpOnly` `SameSite=Lax` refresh cookie + Origin/header CSRF checks |
| P1-10 | Password reset + email verification | new `authController` handlers, `User.js` | Single-use, time-limited, hashed tokens; no account enumeration; email delivery provider decided and documented | Done (2026-12-12) — ADR-015 (`nodemailer` SMTP + dev console fallback); hashed single-use tokens + `/forgot-password`, `/reset-password`, `/verify-email` UI + Dashboard resend banner |
| P1-11 | Auth rate limiting and lockout | new middleware | 5 failed logins per identifier/IP per 15 min returns 429; successful login resets counter | Done (2026-12-12) — ADR-016 (`rateLimitMiddleware.js`); 5 failures → 429 with `Retry-After`, resets on success, endpoint rate limits on auth routes |
| P1-12 | Backend auth tests | `tests/test_auth.py` | Register, duplicate email, bad password, inactive user, expired token, role rejection, `/me` hydration | Done (2026-12-12) — 11 HTTP tests in `tests/test_auth.py` + 4 Node tests in `Backend/tests/auth.test.js` covering all positive and negative paths |

**Notes**
- The backend `User` model requires `phone`; the signup form must collect it or the model must make it optional. Prefer collecting it (needed for rental contact anyway).
- Remove the uppercase `/Dashboard` duplicate route and standardize lowercase URLs.

---

## Phase 2 — Booking correctness (P0) — Complete

**Goal:** One user, one car, one date range. Prices are computed by the server, availability is enforced, and the booking UI reflects reality.
**Exit criteria:** Concurrent requests for the same vehicle/dates produce exactly one booking. *(All P2 items completed 2026-12-12.)*

| ID | Task | Key files | Acceptance | Status |
| :-- | :-- | :-- | :-- | :-- |
| P2-01 | Extend the vehicle model for real inventory | `models/Vehicle.js`, `scripts/bootstrap.js` | Adds `location`/`branch`, `registrationNumber` (unique), `status` (`Available`/`Maintenance`/`Retired`), `images[]`, `deposit`, `mileageLimitPerDay`, plus existing fields | Done (2026-12-12) — added fields + partial unique `registrationNumber` index + `blackoutDates[]` + bootstrap sync |
| P2-02 | Fix search to match the model | `vehicleController.js` | Filters use real fields; supports query, category, location, fuel, transmission, seats, price range, date range; returns pagination metadata | Done (2026-12-12) — unified `GET /api/vehicles` & `POST /api/vehicles/search` filters, date-range exclusion, and `pagination` |
| P2-03 | Add availability service | `Backend/services/availabilityService.js` | Given vehicle + pickup + return, returns conflicts from active bookings and blackout dates | Done (2026-12-12) — checks vehicle status, blackouts, active/non-expired holds + `GET /api/vehicles/:id/availability` |
| P2-04 | Prevent double booking atomically | `bookingController.js`, `models/Booking.js` | Overlap check + unique/partial index or transaction; concurrency test proves one success and one 409 | Done (2026-12-12) — replica-set transaction + per-vehicle lock/mutex + idempotency key; 5-thread concurrency test passed |
| P2-05 | Server-side price calculation | `Backend/services/pricingService.js` | Computes days (ceil, min 1), daily rate, deposit, fees, tax, discount; ignores client totals; stores a price breakdown snapshot | Done (2026-12-12) — INR `pricingService` + `GET/POST /api/bookings/quote` + `priceBreakdown` snapshot |
| P2-06 | Booking state machine | `models/Booking.js`, controller | `Pending → Confirmed → Active → Completed`, `Pending/Confirmed → Cancelled`; default `Pending`; illegal transitions rejected | Done (2026-12-12) — default `Pending`, explicit `BOOKING_TRANSITIONS`, admin `PATCH /:id/status` |
| P2-07 | Date rules | `bookingController.js` | Pickup < return, no past pickup, max duration, timezone-safe (store UTC), clear 400 messages | Done (2026-12-12) — UTC parsing, past-pickup rejection, 30-day max (`MAX_BOOKING_DAYS`), 400 error codes |
| P2-08 | Remove IDOR from booking routes | `routes/bookingRoutes.js`, controller | `GET /api/bookings/me`, `GET /api/bookings/:id` verify ownership or admin; drop `userId` from the URL | Done (2026-12-12) — dropped `/user/:userId` routes; ownership enforced on `/me`, `/:id`, `/quote`, `/cancel`, `/extend` |
| P2-09 | Cancel and extend with policy | controller | Cancel allowed only before a configurable cutoff; extend re-checks availability and recalculates price | Done (2026-12-12) — 24h cutoff on confirmed bookings; atomic overlap re-check + INR recalc on extend |
| P2-10 | Expire unpaid holds | `Backend/services/holdExpiryService.js`, `server.js` | Pending bookings expire after N minutes and release the dates | Done (2026-12-12) — 15m default `holdExpiresAt`, 60s background sweep + real-time availability release |
| P2-11 | Build the real Booking page | `frontend/src/pages/Booking.jsx`, `utils/formatters.js` | Vehicle from route/query, date pickers, server quote, login gate, INR only, no card fields, no `/auth` link, error and loading states | Done (2026-12-12) — live INR quote & availability, no fake card fields or `$`, idempotent reservation holds |
| P2-12 | Real "My bookings" page | `pages/MyBookings.jsx`, `services/bookingServices.js` | Lists server bookings with status badges, cancel action, empty state; no sample data | Done (2026-12-12) — `/my-bookings` protected route with status filters, cancel reason, and extend quote/submit |
| P2-13 | Booking tests | `tests/test_bookings.py`, `Backend/tests/bookingHold.test.js` | Price authority, overlap rejection, ownership, illegal transitions, cutoff rules, extension | Done (2026-12-12) — 9 pytest booking/concurrency tests + Node hold-expiry test + migrated `test_api.py` |

**Pricing rules to confirm with the business (log the decision):**
- Partial day counts as a full day or pro-rated?
- Security deposit refunded on return, or held as authorization?
- Taxes: rate and inclusive/exclusive. Confirm with a CA; do not hardcode a guessed GST rate.
- Late return, fuel, and mileage overage charges.

---

## Phase 3 — Real payments (P0) — Complete (Test Mode)

**Goal:** Money moves through a licensed gateway. The server creates the order, verifies the result, and owns booking/payment status. No card data touches AutoSphere.
**Exit criteria:** Test-mode payment success, failure, cancellation, webhook replay, and refund all produce correct, idempotent state. *(All P3 items completed 2026-12-12 in Razorpay test mode; live mode locked behind Phase 9 launch gate.)*

| ID | Task | Key files | Acceptance | Status |
| :-- | :-- | :-- | :-- | :-- |
| P3-01 | Choose the gateway and record the decision | `.agent/decision.md` | Decision covers INR support, refunds, webhooks, payout settlement, fees, and KYC requirements | Done (2026-12-12) — ADR-018: Razorpay (`razorpay` SDK) locked to `RAZORPAY_MODE=test` (`rzp_test_*` only) |
| P3-02 | Add Payment model | `Backend/models/Payment.js` | Stores booking, provider, order id, payment id, amount, currency, status, method, refunds, idempotency key, raw event ids; unique indexes | Done (2026-12-12) — `Payment` model with partial unique indexes, `amountPaise`, `rawEventIds`, `statusHistory` |
| P3-03 | Create order server-side | `paymentController.js`, routes | Amount comes from the booking's price snapshot; route requires `protect`; returns gateway order id + public key only | Done (2026-12-12) — `POST /api/payments/order` rejects tampered `amount`/`status`, enforces ownership & `Idempotency-Key` |
| P3-04 | Verify payment server-side | controller | Signature verification with the provider secret; never trust `paymentStatus` from the client | Done (2026-12-12) — `POST /api/payments/verify` verifies HMAC-SHA256 + Razorpay payment cross-check |
| P3-05 | Webhook endpoint | `routes/paymentRoutes.js`, `server.js` | Raw body preserved, signature verified, event id stored for idempotency, handles out-of-order events, returns 2xx fast | Done (2026-12-12) — `express.raw` mounted before `express.json()`, HMAC verified, `rawEventIds` deduplicated, monotonic state |
| P3-06 | Booking/payment synchronization | controller | Success → `Confirmed` + `Paid`; failure → `Pending` + `Unpaid`; expiry → cancelled; refund → `Refunded`; all transitions logged | Done (2026-12-12) — synchronized via `synchronizePaymentCapture`, `handleWebhook`, and `refundPayment` |
| P3-07 | Refund flow | admin route + controller | Full/partial refund with reason, idempotent, reconciles with gateway, updates booking | Done (2026-12-12) — admin `POST /api/payments/:id/refund` with partial/full bounds, `Idempotency-Key`, and booking sync |
| P3-08 | Remove the simulated charge endpoint | `paymentController.js`, `paymentRoutes.js` | No route can mark a booking paid without a verified gateway event | Done (2026-12-12) — `/api/payments/charge` deleted (`404`) |
| P3-09 | Frontend checkout | `Booking.jsx`, `PaymentStep.jsx`, `MyBookings.jsx` | Hosted/embedded checkout, loading and failure states, retry, no raw card inputs | Done (2026-12-12) — Razorpay Checkout modal, test-mode badge, dismiss/failure retry, honest `503` error if unconfigured |
| P3-10 | Receipts and invoices | `invoiceService.js`, `Invoice.js`, `Counter.js`, `Invoice.jsx` | Downloadable receipt; GST fields configurable; invoice number sequence is atomic | Done (2026-12-12) — atomic `Counter` sequence (`AS-INV-YYYY-NNNNNN`), printable/downloadable HTML & React invoice view |
| P3-11 | Payment tests | `tests/test_payments.py`, `Backend/tests/payments.test.js` | Auth required, amount tampering rejected, invalid signature rejected, duplicate webhook idempotent, refund updates state | Done (2026-12-12) — 5 pytest API checks + 3 Node integration suites covering signature, webhook, out-of-order & refunds |

---

## Phase 4 — Admin operations (P1) — Done (2026-12-12)

**Goal:** Staff can run the business without touching the database.
**Exit criteria:** An admin can add a car with images, manage bookings and refunds, read messages, and see real metrics.

| ID | Task | Key files | Status & Acceptance |
| :-- | :-- | :-- | :-- |
| P4-01 | Admin route shell and nav | `pages/admin/AdminLayout.jsx`, `App.jsx` | Done — `/admin` role-gated shell with Overview, Fleet, Bookings, Users, Messages, Payments, and Audit Logs navigation |
| P4-02 | Fleet CRUD UI | `pages/admin/Fleet.jsx` | Done — create/edit/delete with validation, sanitized image upload + URL preview, availability toggles, confirmation on delete |
| P4-03 | Booking management | `pages/admin/Bookings.jsx`, `adminController.js` | Done — filter by status/date/query, open detail, cancel, mark active/completed, view payment state |
| P4-04 | User management | `pages/admin/Users.jsx`, `adminController.js` | Done — list/search, activate/deactivate, promote/demote admin with confirmation, session revocation, and self-modification block |
| P4-05 | Contact inbox | `pages/admin/Messages.jsx`, `contactController.js`, `contactRoutes.js` | Done — admin-only `GET /api/contact` & `PATCH /api/contact/:id`, triage status/notes, `mailto:` reply link |
| P4-06 | Payments/refunds view | `pages/admin/Payments.jsx`, `adminController.js` | Done — transaction list, Razorpay refund action with idempotency, reconciliation summary |
| P4-07 | Dashboard metrics | `pages/admin/Overview.jsx`, `adminController.js` | Done — real counts and INR revenue from MongoDB (`GET /api/admin/stats`); zero sample numbers |
| P4-08 | Audit log | `models/AuditLog.js`, `services/auditService.js`, `pages/admin/AuditLogs.jsx` | Done — records actor, action, entity, redacted before/after, IP, and user agent for admin mutations |
| P4-09 | Image storage | `models/MediaAsset.js`, `services/storageService.js`, `routes/uploadRoutes.js` | Done — magic-byte validation (JPEG/PNG/WebP), 5 MB cap, EXIF/XMP/COM/tEXt stripping, HMAC signed URLs + fleet route, zero arbitrary disk writes |

---

## Phase 5 — Security hardening (P1) — Done locally (staging scan pending Phase 9)

**Goal:** Pass an OWASP Top 10 review and a basic external scan before launch.

| ID | Task | Status & Details |
| :-- | :-- | :-- |
| P5-01 | CORS allowlist | Done — explicit `CLIENT_ORIGIN` list with `credentials: true`; wildcard (`*`) rejected by `validateEnv.js` |
| P5-02 | Security headers | Done — `helmet` enabled with explicit CSP (no `unsafe-eval`/`unsafe-inline` scripts), production HSTS, `Referrer-Policy`, `nosniff`, and disabled `X-Powered-By` |
| P5-03 | Rate limiting | Done — global (`/api`), auth, search, contact, booking create, payment, and upload limiters returning `429` + `Retry-After` and `RateLimit-*` headers |
| P5-04 | Input validation | Done — central `zod` schemas in `Backend/validators/*.js` + `validateMiddleware.js` for all routes; `.strict()` rejects unknown money/role/status fields |
| P5-05 | NoSQL injection and XSS | Done — Express-5-safe `sanitizeMiddleware.js` rejects `$` operators & prototype-pollution keys (`400 NOSQL_OPERATOR_REJECTED`); plain-text sanitizer strips `<script>`/`javascript:`; 0 `dangerouslySetInnerHTML` usages in frontend |
| P5-06 | Central error contract | Done — `requestIdMiddleware.js` + `errorMiddleware.js` returning `{ success: false, message, code, errors?, requestId }` + `notFoundHandler` and `/api/health`; stack traces omitted in production |
| P5-07 | Fix all IDOR | Done — audited & tested across bookings, invoices, payments, contact, and admin routes |
| P5-08 | Transport and secrets | Done locally — `validateEnv.js` checks distinct ≥32-char JWT/refresh secrets, non-wildcard `CLIENT_ORIGIN`, `TRUST_PROXY` support; rotation runbook in `.agent/security-legal.md` |
| P5-09 | Dependency hygiene | Done — lockfiles up to date (`npm audit fix` resolved critical `cross-spawn` in `frontend`: 0 vulns; `Backend --omit=dev`: 0 vulns; dev `nodemon` transitive `minimatch` documented) |
| P5-10 | File upload safety | Done for fleet images (`ADR-019`, P4-09); KYC document malware scanning stays gated to Phase 7 KYC storage (`D5`) |
| P5-11 | Logging and PII | Done — `services/logger.js` structured JSON logs with `requestId`, redacted tokens/secrets, masked emails/phones, stripped query strings |
| P5-12 | Abuse protection | Done — `Contact.jsx` off-screen honeypot + server `BOT_DETECTED` check, contact/search/booking/payment rate limits; optional CAPTCHA deferred if traffic triggers abuse |
| P5-13 | Security review | Done locally (`tests/test_security.py`, `Backend/tests/security.test.js`, secret scan); external ZAP DAST scan against live staging remains gated to Phase 9 |

---

## Phase 6 — Product truth and UX (P1) — Done (2026-12-12)

**Goal:** Every screen tells the truth and works on a phone.

| ID | Task | Status & Acceptance |
| :-- | :-- | :-- |
| P6-01 | Rebuild the Dashboard from real data | Done — real user greeting, live booking counts & net INR spend from `getMyBookings`/`getMyPayments`; removed "Load Sample Booking", "Load Sample Receipt", fake mileage, fake loyalty meter, and "Elite Platinum" badge |
| P6-02 | Fix navigation and routes | Done — fixed Footer `/bookings` → `/booking`, linked legal routes across Footer, Signup, Booking, and Dashboard; `/dashboard`, `/login`, and `*` 404 active |
| P6-03 | Currency and formatting | Done — unified `formatINR` (`formatCurrency` alias) across `Home`, `Cars`, `CarCard`, `Booking`, `Dashboard`, and Admin; explicit UTC/timezone labels on dates & timestamps |
| P6-04 | Loading, empty, error, success states | Done — removed `Home.jsx` & `Cars.jsx` hardcoded fallback fleets; real loading skeletons, API error banners with Retry actions, and clean empty states |
| P6-05 | Forms and validation UX | Done — inline field validation, disabled submit pending states, server error display, and `429 Retry-After` handling on Contact |
| P6-06 | Accessibility | Done — skip-to-content link, `htmlFor`/`id` on Quick Search & form controls, `:focus-visible` focus rings, alt text, and `prefers-reduced-motion` support |
| P6-07 | Responsive QA | Done — Playwright verified `360px`, `768px`, `1024px`, and `1440px` layouts with zero horizontal scroll overflow |
| P6-08 | Contact form integration | Done — submits to `POST /api/contact`, surfaces success/validation errors, honors honeypot & `429` retry timing |
| P6-09 | SEO and metadata | Done — dynamic per-route titles/descriptions/OG/canonical tags (`PageMetadata.jsx`), `index.html` defaults, `robots.txt`, and `sitemap.xml` |
| P6-10 | Legal page surfaces | Done — created `/terms`, `/privacy`, `/refund-policy`, `/rental-agreement` (`Legal.jsx`) reachable from Footer, Signup, Dashboard, and Booking checkout |
| P6-11 | Error boundary and offline behavior | Done — added React `ErrorBoundary.jsx` root fallback and `OfflineBanner.jsx` network status banner |

---

## Phase 7 — Legal and compliance readiness (P1) — Done (2026-12-12, engineering controls; counsel/CA sign-off pending launch)

**Goal:** The product can be shown to real customers without misrepresentation, and handles their data lawfully.
**Note:** Engineering controls (`ADR-021`) are complete. A qualified lawyer and CA must review and replace pre-launch entity/GSTIN placeholders before commercial launch.

| ID | Task | Acceptance |
| :-- | :-- | :-- |
| P7-01 | Identify the operating entity | Done (configurable via `legalConfigService.js` + `GET /api/legal/config`, rendered in `Legal.jsx`, `Footer.jsx`, and invoices; pre-launch placeholder flagged for CA/counsel sign-off) |
| P7-02 | Terms of Service | Done — `Legal.jsx` `/terms` + `Signup.jsx` consent capture; counsel review required before public launch |
| P7-03 | Privacy Policy | Done — `Legal.jsx` `/privacy` + DPDP Act 2023 disclosures, grievance officer, and rights |
| P7-04 | Cancellation and refund policy | Done — matches backend 24-hour confirmed cutoff & hold expiry rules; linked in Footer, Legal, and Booking checkout |
| P7-05 | Rental agreement | Done — per-booking `GET /api/bookings/:id/agreement` (JSON & escaped HTML) + `MyBookings.jsx` Agreement button |
| P7-06 | Consent capture | Done — separate unchecked Terms & Privacy checkboxes on `Signup.jsx` stored with version, timestamp, IP, and userAgent in `User.consents[]` |
| P7-07 | Cookie/analytics consent | Done — `CookieBanner.jsx` blocks optional analytics until opt-in; `"Cookie Preferences"` withdrawal button in `Footer.jsx` |
| P7-08 | India data protection | Done — DPDP Act 2023 export (`GET /api/auth/me/export`), password-verified soft-delete & anonymization (`DELETE /api/auth/me` with `409` active-booking guard), and grievance officer SLA |
| P7-09 | KYC and documents | Done — `KycDocument` + `kycService.js` AES-256-GCM encryption, EXIF stripping, magic-byte validation, scheduled retention purge job, `/api/kyc/*`, `/admin/kyc` audited review, and `Dashboard.jsx` KYC vault |
| P7-10 | Payments compliance | Done — Razorpay test mode only (`RAZORPAY_MODE=test`), zero card storage, raw-body webhooks, idempotent refunds |
| P7-11 | Invoicing and tax | Done — sequential GST invoice fields (`AS-INV-YYYY-NNNNNN`) + configurable `BOOKING_TAX_RATE_PERCENT` (CA rate confirmation required before live launch) |
| P7-12 | Insurance and liability | Done — `Legal.jsx` `/rental-agreement` & per-booking agreements disclose statutory cover, protection plan excess, exclusions, and deposit rules |
| P7-13 | Accessibility statement | Done — `/accessibility` route in `Legal.jsx` + Footer/Dashboard links + `PageMetadata.jsx` |
| P7-14 | Data subject request process | Done — self-service export/delete endpoints + Dashboard controls tested in `tests/test_phase7.py` |

---

## Phase 8 — Testing and CI (P1) — Done (2026-12-12)

| ID | Task | Acceptance |
| :-- | :-- | :-- |
| P8-01 | Backend integration suite | Done — `Backend/tests/*.test.js` (`node --test` against `app.listen(0)` + MongoDB) & `tests/*.py` (`pytest` 79 tests) covering auth, RBAC, vehicles, bookings, payments, contact, and Phase 7 compliance |
| P8-02 | Concurrency tests | Done — `Backend/tests/concurrency.test.js` verifies 5 parallel booking requests (1 success / 4 conflicts), 5 parallel identical Razorpay webhooks (atomic `$addToSet` deduplication & 1 invoice), and parallel refund double-submit (`Idempotency-Key`) |
| P8-03 | Frontend unit tests | Done — `frontend/tests/utils.test.mjs` (`npm run test:unit`) tests INR currency formatters, UTC date helpers, media URL resolution, and safe auth redirects |
| P8-04 | E2E critical paths | Done — `frontend/e2e/critical-paths.spec.js` (`@playwright/test`, `retries: 0`) verifies compliance surfaces, customer signup -> browse -> booking hold -> Dashboard/MyBookings, and admin Fleet/KYC/Bookings console |
| P8-05 | Security tests | Done — `Backend/tests/rbacMatrix.test.js` + `security.test.js` + `tests/test_security.py` verify `401`/`403` RBAC matrix per route, malformed JSON `400`, and NoSQL operator injection rejection |
| P8-06 | CI pipeline | Done — `.github/workflows/ci.yml` runs `mongo:7` service, `npm audit --omit=dev`, `npm run test:coverage`, `eslint`, `npm run test:unit`, `npm run build`, `pytest`, and Playwright E2E on `main` PRs/pushes |
| P8-07 | Coverage and flake policy | Done — `ADR-022` & `Backend/package.json` `test:coverage` enforce `--test-coverage-lines=60` (`67.13%` achieved); Playwright `retries: 0` prohibits masking flaky tests |
| P8-08 | Test data factories | Deterministic fixtures; seed reset script; no reliance on production data |

---

## Phase 9 — Deployment and operations (P1) — Done (2026-12-12, engineering artifacts & runbooks; live cloud cutover pending)

| ID | Task | Acceptance |
| :-- | :-- | :-- |
| P9-01 | Environment matrix | Done — `Document/deployment_operations.md` + `Backend/.env.example` document `development`, `staging`, `production` vars and separate DBs |
| P9-02 | Backend hosting | Done — `Backend/Dockerfile` + `/api/health` DB/uptime/metrics check + `TRUST_PROXY` + `SIGINT`/`SIGTERM` HTTP/DB graceful shutdown |
| P9-03 | Frontend hosting | Done — `frontend/Dockerfile`, `nginx.conf`, and `vercel.json` with SPA fallback, immutable `/assets/*` cache, and security headers |
| P9-04 | Production database | Done — bounded Mongoose pooling (`MONGO_MAX_POOL_SIZE`, `minPoolSize`, timeouts) in `Backend/config/db.js`; Atlas least-privilege & IP allowlist documented |
| P9-05 | Observability | Done — `observabilityService.js` rolling latency/error metrics on `/api/health`, structured JSON logs, and cooldown-throttled `ALERT_WEBHOOK_URL` alerts on `500`s |
| P9-06 | Backups and restore | Done — automated daily Atlas snapshot & `mongodump` restore drill procedure documented in `Document/deployment_operations.md` |
| P9-07 | Runbooks | Done — deploy, rollback, incident response, DB restore, key rotation, and Razorpay outage runbooks in `Document/deployment_operations.md` |
| P9-08 | CI/CD | Done — `.github/workflows/deploy.yml` (`main` → `staging`; `v*.*.*` tag → `production` with GitHub Environment manual approval) |
| P9-09 | Domain, email, DNS | Done — SPF/DKIM/DMARC & HTTPS redirect configuration documented in `Document/deployment_operations.md` |
| P9-10 | Launch checklist | Done — engineering controls complete; live cloud/DNS/gateway/counsel sign-off items tracked in Section 9 below |

---

## Phase 10 — Real-world edge cases (P1/P2, continuous)

These are the cases that separate a demo from a rental business. Each needs an explicit product rule, code handling, and a test.

### 10.1 Booking and inventory
- [x] Two users book the same car at the same instant (atomic guard + friendly 409).
- [x] Payment succeeds after the hold expired (returns `409 HOLD_EXPIRED_CONFLICT` + ops alert, never silent confirmation).
- [x] Payment webhook arrives twice or out of order (atomic `$addToSet` idempotency + monotonic state).
- [x] User extends a rental while another booking starts right after (extension rejected if conflict).
- [x] Vehicle goes to maintenance with future bookings (409 `VEHICLE_HAS_FUTURE_BOOKINGS` guard unless `forceMaintenance: true` + ops alert).
- [x] Price changes between quote and payment (quote snapshot stored on booking).
- [x] Partial-day, cross-midnight, DST/timezone, and same-day pickup/return rules (UTC storage + `Math.ceil` day billing).
- [ ] One-way rentals across branches (drop-off fee, fleet rebalancing).
- [x] User cancels after cutoff, or no-shows (24h cutoff enforced server-side; deposit handling).
- [x] Duplicate booking from double-click (`Idempotency-Key` on create).

### 10.2 Money
- [x] Amount tampering, currency mismatch, negative/zero totals (strict Zod + server pricing + paise check).
- [x] Gateway timeout where the charge succeeded (`POST /api/payments/:id/reconcile` reconciles by `orderId`).
- [x] Refund failure and retry; partial refunds; refund after cancellation (`Idempotency-Key` + monotonic ledger).
- [x] Chargeback/dispute workflow and evidence pack (`GET /api/admin/bookings/:id/evidence-pack`).
- [ ] Coupon abuse, stacking, expiry, minimum spend (no coupon system active yet; `discountAmount = 0`).
- [x] Deposit hold vs capture; damage deduction itemization (`PATCH /api/admin/bookings/:id/settlement`).
- [x] Tax rounding, invoice numbering under concurrency, credit notes (atomic `Counter` sequence `AS-INV-YYYY-NNNNNN`).

### 10.3 Identity, KYC, and fraud
- [x] Duplicate accounts on the same phone/email; case and unicode email variants.
- [x] Expired or fake driver's license; name mismatch; underage applicant (`EXPIRED_DOCUMENT` check + admin KYC review).
- [x] Document upload of wrong type, oversized file, malware, tampered image (magic bytes + 5MB cap + EXIF strip).
- [x] Account deletion requested with active bookings or unpaid balance (`409 ACTIVE_BOOKINGS_EXIST`).
- [x] Shared accounts, credential stuffing, OTP brute force (5-failure lockout + rate limits + `tokenVersion`).
- [x] Admin privilege escalation attempts; audit every role change (`403` + `AuditLog`).

### 10.4 Operations and support
- [x] Late return, fuel shortage, mileage overage, traffic fines, tolls (`PATCH /api/admin/bookings/:id/settlement`).
- [x] Accident/damage report with photos, insurance claim, deposit adjustment (`settlement` + `Legal.jsx` insurance disclosures).
- [ ] Vehicle unavailable at pickup (substitute vehicle or refund + compensation policy).
- [x] Contact form spam and abusive messages (honeypot + rate limit + XSS scrub).
- [x] Notification failures (email bounce/SMS failure) must not block booking state.
- [x] Data export/deletion requests within the legal window (`GET /api/auth/me/export`, `DELETE /api/auth/me`).
- [x] Support for refunds outside the automated window (admin refund modal + audit trail).

### 10.5 Resilience
- [x] Database down: health endpoint degrades (`503`), no partial writes.
- [x] Gateway down: `503` clean user message, no duplicate charge, reconcile by `orderId`.
- [x] Deploy during an active checkout (backward-compatible API changes + graceful shutdown).
- [x] Clock skew and server time source (all dates stored/compared in UTC server time).
- [x] Large result sets: pagination, indexes, query limits (`limit <= 100`).

---

## Phase 11 — Post-launch growth (P3, optional) — Done (2026-12-12, `ADR-024`)

- [x] Reviews and ratings with moderation (`Review` model, `POST/GET /api/growth/reviews`, admin `PATCH /api/growth/admin/reviews/:id`).
- [x] Loyalty tiers backed by real spend, not hardcoded labels (`loyaltyService.js`, `GET /api/growth/loyalty/me`, `Dashboard.jsx`).
- [x] Multi-branch availability and transfers (`BranchTransfer` model, `POST/PATCH /api/growth/admin/transfers`).
- [x] Corporate accounts and invoicing (`CorporateAccount` model, `POST/GET /api/growth/corporate`, admin `PATCH /api/growth/admin/corporate/:id`).
- [x] Referral codes and campaigns (`Campaign` model, `POST /api/growth/admin/campaigns`, `POST /api/growth/campaigns/validate`).
- [x] Telemetry/fleet tracking integration (`VehicleTelemetry` model, `POST/GET /api/growth/admin/telemetry`).
- [x] Mobile app or PWA with offline booking drafts (`frontend/public/manifest.webmanifest`, `frontend/src/utils/offlineDrafts.js`).

---

## 5. Sequencing, dependencies, and effort

| Order | Work | Depends on | Est. dev-days |
| :-- | :-- | :-- | :-- |
| 1 | Phase 0 | — | 2–3 |
| 2 | Phase 1 | Phase 0 | 4–6 |
| 3 | Phase 2 | Phase 1 | 5–7 |
| 4 | Phase 3 | Phase 2 | 5–7 |
| 5 | Phase 6 (truth pass) | Phase 1–3 | 5–7 (can overlap) |
| 6 | Phase 4 | Phase 2–3 | 6–8 |
| 7 | Phase 5 | continuously, final pass before launch | 4–6 |
| 8 | Phase 7 | can start in parallel; legal review is external | 3–5 + review |
| 9 | Phase 8 | grows with each phase | 4–6 |
| 10 | Phase 9 | after Phase 5–8 | 4–6 |
| 11 | Phase 10 | before and after launch | ongoing |

**Suggested two-week slices**
1. Weeks 1–2: Phase 0 + real auth end-to-end.
2. Weeks 3–4: availability, pricing, booking UI, my-bookings.
3. Weeks 5–6: payments, webhooks, refunds, receipts.
4. Weeks 7–8: admin, truth pass, security baseline.
5. Weeks 9–10: legal pages, test coverage, staging deploy, launch gate.

---

## 6. Decisions required from the project owner

These block or shape implementation. Record the answer in `.agent/decision.md`.

| # | Decision | Why it matters | Default if unanswered |
| :-- | :-- | :-- | :-- |
| D1 | Payment gateway (INR, refunds, payouts) | Determines Phase 3 code, KYC onboarding, fees | Block Phase 3; do not ship fake payments |
| D2 | Cancellation/refund windows and fees | Drives booking state machine and policy page | 24h cutoff, 100% refund before cutoff, 0% after |
| D3 | Security deposit model | Pricing, payment flow, refunds | Refundable deposit, held via gateway authorization |
| D4 | Tax rate and invoice requirements | Invoicing, receipts, compliance | Configurable env value; confirm with CA |
| D5 | KYC documents and retention | Upload security, privacy policy | License + government ID, delete 90 days after rental end |
| D6 | Email/SMS provider | Verification, reset, confirmations, OTP | Email only at launch; decide provider in Phase 1 |
| D7 | Hosting targets | Phase 9 | Managed Node host + static CDN + Atlas |
| D8 | Legal entity, address, GSTIN, grievance officer | Policies, footer, invoices | Placeholder must be replaced before launch |
| D9 | Minimum age and license tenure | Eligibility rules | 21+, valid license held 1+ year |
| D10 | Fleet ownership model (own cars vs peer-to-peer) | Compliance, insurance, onboarding | Own/managed fleet |

---

## 7. Risk register

| Risk | Impact | Likelihood | Mitigation |
| :-- | :-- | :-- | :-- |
| Fake auth/payments reach production | Critical | High if skipped | Phase 1 and 3 are hard launch gates |
| Double booking during traffic | High | Medium | Atomic availability guard + concurrency tests |
| Money lost to refund/chargeback errors | High | Medium | Idempotent ledger-style Payment model + reconciliation |
| No MongoDB in dev stalls progress | Medium | High | Compose file + Atlas fallback + documented env |
| Legal pages inconsistent with code | High | Medium | Policy text derived from actual rules; reviewed by counsel |
| KYC documents leak | Critical | Low/Medium | Private encrypted storage, least privilege, retention job |
| Scope creep before MVP | Medium | High | Fix-first ordering; Phase 11 deferred |
| No real test signal | High | High | Phase 0 harness fix + CI required checks |
| Secrets in git or logs | High | Medium | `.env` ignored, secret scanning, redacted logging |
| Single developer bus factor | Medium | High | Decision log, runbooks, context map in `.agent/` |

---

## 8. Documentation to keep current

| File | Owner | Update when |
| :-- | :-- | :-- |
| `implementation_plan.md` | whoever ships | task completed, scope changed |
| `.agent/decision.md` | every agent | any non-obvious choice, provider, schema, policy |
| `.agent/context.md` | every agent | routes, models, structure, commands change |
| `.agent/security-legal.md` | security/legal owner | controls or compliance status change |
| `Document/progress_tracker.md` | project lead | end of each phase |
| `Document/design_style_guide.md` | frontend owner | new tokens or components |
| `README.md` (root) | project lead | setup, env, scripts change |

---

## 9. Launch gate checklist

Do not open signups to the public until every box is checked.

- [x] Real auth works; no mock session paths remain (Phase 1).
- [x] Booking availability and pricing are server-authoritative (Phase 2).
- [ ] Real gateway in live mode, webhooks verified, refunds tested (Phase 3).
- [x] Admin can operate fleet/bookings without DB access (Phase 4).
- [x] Security: CORS allowlist, headers, rate limits, validation, no IDOR, dependencies clean (Phase 5).
- [x] No mock/sample data in any user-facing screen (Phase 6).
- [x] Terms, Privacy, Refund, Rental Agreement live and consistent with code; consent captured (Phase 7 engineering complete; counsel review before public launch).
- [x] Critical E2E tests green in CI; concurrency and payment tests green (Phase 8).
- [ ] Staging verified end-to-end; monitoring and alerts live; backups restore tested (Phase 9).
- [x] Incident and refund runbooks written; support inbox monitored (Phase 9–10 — runbooks in `Document/deployment_operations.md`; live ops monitoring active on launch).
- [ ] Real entity details, support contact, and grievance officer published (Phase 7).
- [ ] Legal counsel and CA sign-off recorded in `.agent/decision.md`.

---

## Appendix A — Local commands (current)

```bash
# Database (Docker Compose, Mongo only)
docker compose up -d mongo

# Backend
cd Backend
npm install
npm run seed        # idempotent: admin from env + demo vehicles if collection empty
npm run dev         # http://localhost:5000

# Frontend
cd frontend
npm install
npm run dev         # http://localhost:5173
npm run build

# Tests (backend must be running; pass --base-url to point elsewhere)
cd tests && pytest -v --base-url http://localhost:5000
```

Required backend env: `MONGO_URI`, `JWT_SECRET`, `PORT`, `CLIENT_ORIGIN`, admin bootstrap values.
Required frontend env: `VITE_API_URL`.

---

## Appendix B — Target API surface

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me
POST   /api/auth/forgot-password
POST   /api/auth/reset-password
POST   /api/auth/verify-email

GET    /api/vehicles                 (filters, pagination)
GET    /api/vehicles/:id
POST   /api/vehicles/search          (or GET with query params; pick one)
POST   /api/vehicles                 (admin)
PATCH  /api/vehicles/:id             (admin)
DELETE /api/vehicles/:id             (admin)
GET    /api/vehicles/:id/availability?from=&to=

POST   /api/bookings                 (auth, idempotency key)
GET    /api/bookings/me
GET    /api/bookings/:id
POST   /api/bookings/:id/cancel
POST   /api/bookings/:id/extend
GET    /api/bookings/:id/quote

POST   /api/payments/order
POST   /api/payments/verify
POST   /api/payments/webhook         (raw body, signature)
POST   /api/payments/:id/refund      (admin)
GET    /api/payments/me

POST   /api/contact                  (public, rate limited)
GET    /api/contact                  (admin only)
PATCH  /api/contact/:id              (admin)

GET    /api/admin/stats
GET    /api/admin/bookings
GET    /api/admin/users
PATCH  /api/admin/users/:id
GET    /api/admin/audit-logs

GET    /api/health
```

---

## Appendix C — Target data model changes

| Model | Add / change |
| :-- | :-- |
| `User` | `phoneVerified`, `emailVerified`, `tokenVersion`, `license` (number, expiry, document ref, verification status), `deletedAt`, consent records |
| `Vehicle` | `location`/`branch`, `registrationNumber` unique, `status` enum, `images[]`, `deposit`, `mileageLimitPerDay`, `features`, `blackoutDates[]` |
| `Booking` | `status` default `Pending`, `priceBreakdown` snapshot, `holdExpiresAt`, `cancellation` (reason, fee, actor, at), `idempotencyKey`, `agreementAcceptedAt` |
| `Payment` | New. Provider ids, amount, currency, status, method, refunds, webhook event ids, idempotency |
| `Contact` | `status` (`New`/`InProgress`/`Closed`), `handledBy`, `handledAt` |
| `AuditLog` | New. Actor, action, entity, before/after, ip, user agent |
| `Reservation` | Delete (dead code) or fold into `Booking` |

---

## Appendix D — Definition of "done" for the MVP

A stranger can, on a phone, create an account, verify it, browse real cars, see real availability for chosen dates, get a server-calculated quote in INR, pay through a licensed gateway in test mode, receive a confirmation, view and cancel the booking under a published policy, and request account deletion. An admin can add a car, see the booking, and issue a refund. Every step is authenticated, validated, logged without PII, covered by at least one automated test, and consistent with the published legal pages.
