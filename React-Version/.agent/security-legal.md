# AutoSphere — Security & Legal Launch Checklist

> **Not legal advice.** This file is an engineering and operations checklist. Indian data protection, consumer, motor-vehicle, tax, and payments rules must be reviewed by a qualified lawyer and a CA before public launch. Record their sign-off in `.agent/decision.md`.
>
> Status values: `Open` (not started), `In progress`, `Done`, `N/A`. Update with the date and the commit/PR when a control is verified.

---

## 1. Assets and threat model

**Sensitive assets**

- User credentials (hashed passwords), phone/email, addresses, driver's license and ID document images.
- Booking and payment records, refunds, invoices.
- Admin accounts and the ability to change fleet, prices, bookings, and refunds.
- `JWT_SECRET`, `MONGO_URI`, payment gateway secrets and webhook signing secret.
- Vehicle availability and pricing integrity.

**Primary threats**

| Threat | Impact | Primary controls |
| :-- | :-- | :-- |
| Account takeover (credential stuffing, weak reset) | High | Rate limits, lockout, single-use reset tokens, optional MFA for admins |
| IDOR on bookings/payments/uploads | High | Derive identity from token, ownership middleware, deny-by-default routes |
| Payment tampering / fake paid status | Critical | Server-side amount + verified gateway signature/webhook |
| Double booking / inventory corruption | High | Atomic availability check, transactions, unique indexes |
| KYC document leak | Critical | Private bucket, encryption, least privilege, short-lived signed URLs, retention job |
| NoSQL injection / mass assignment | High | Schema validation, reject unknown fields, sanitize `$` operators |
| XSS via contact/reviews/admin fields | High | Output encoding, no unsafe HTML, CSP |
| Abuse/spam/scraping | Medium | Rate limits, CAPTCHA/honeypot, pagination caps |
| Secret leakage | High | Secret manager, `.env` ignored, secret scanning, rotation |
| Data loss | High | Atlas backups, tested restore, soft delete for legal holds |

---

## 2. Authentication and authorization baseline

- [x] Passwords: bcrypt cost ≥ 12 (raised to 12 in P1-08), min 8 chars, block common passwords, max 128 chars (`User.js` / `authController.js`).
- [x] Email normalization (trim + lowercase) and phone normalization before uniqueness/storage checks (`User.js` / `authController.js`).
- [ ] Email verification and phone verification for real rentals (email verification shipped in P1-10; phone verification & rental checkout gating pending Phase 2/7).
- [x] Password reset: random 32-byte token, SHA-256 hashed at rest, single use, expires 30 min, invalidates other sessions via `tokenVersion` (`authController.js`).
- [x] Session revocation: `tokenVersion` checked on `protect` & `refresh`; logout increments `tokenVersion` and clears refresh cookie.
- [x] Access token lifetime ≤ 15 min (`15m` default) paired with `7d` refresh cookie (ADR-014).
- [x] Refresh cookie: `httpOnly`, `Secure` (in production), `SameSite=Lax`, scoped path (`/api/auth`), Origin + custom-header CSRF protection.
- [x] Admin routes require `role === 'admin'` **and** active account; every admin mutation writes an audit log (`AuditLog` wired across vehicle, booking, user, contact, refund, and upload mutations in P4-08).
- [x] No route returns password hashes; `select: false` remains on `password` and verification/reset token hashes.
- [x] Role, `isActive`, `tokenVersion`, `emailVerified` rejected on signup; `paymentStatus`, `totalPrice`, `userId` derived server-side on booking creation (Phase 1–2; payment verification remaining for Phase 3).
- [x] Auth endpoints rate limited (per IP and per identifier) with 5-attempt failed-login lockout returning 429 + `Retry-After`.
- [x] Error messages do not reveal whether an email exists (`login` and `forgot-password`).
- [ ] Admin MFA (TOTP) before handling real customer data — recommended, not optional for production finance access.

**Route authorization matrix (target)** — every route must be listed here with its allowed roles.

| Route group | Public | Customer | Admin |
| :-- | :-- | :-- | :-- |
| `POST /api/auth/register`, `/login`, `/forgot-password`, `/reset-password` | Yes | — | — |
| `GET /api/vehicles`, `/api/vehicles/:id`, availability | Yes | Yes | Yes |
| `POST/PATCH/DELETE /api/vehicles*` | No | No | Yes |
| Booking create/list/detail/cancel/extend | No | Own records | All records |
| Payment order/verify | No | Own booking | All |
| `POST /api/payments/webhook` | Gateway signature | — | — |
| Refunds, users, contact inbox, stats, audit logs | No | No | Yes |
| `GET /api/health` | Yes (minimal) | Yes | Yes |

---

## 3. Application security baseline

- [x] CORS allowlist from `CLIENT_ORIGIN`; no `*` with credentials (`validateEnv.js` rejects `*`).
- [x] `helmet` security headers; HSTS in production; CSP compatible with Vite build and Razorpay Checkout (no `unsafe-eval` or inline scripts in prod).
- [ ] HTTPS everywhere; HTTP → HTTPS redirect; secure cookies (`httpOnly` + `SameSite=Lax` + `Secure` in prod implemented; TLS edge redirect configured at Phase 9 host deploy).
- [x] Request body size limit (`100kb` JSON; `256kb` Razorpay webhook raw body; `5 MB` multipart image limit via `multer`).
- [x] Central validation for every route; Zod `.strict()` rejects unknown fields on auth, payments, contact, and admin user mutations (`Backend/validators/*.js`).
- [x] Sanitize Mongo operators in query/body (`sanitizeMiddleware.js` rejects `$` operators and prototype-pollution keys safely on Express 5); no raw `req.query` passed into `find()`.
- [x] Pagination with a hard max (`limit <= 100`); no unbounded list endpoints.
- [x] Rate limits: global (`/api`), auth, payment, contact, booking create, upload, and search returning `429` + `Retry-After` and `RateLimit-*` headers.
- [x] Idempotency keys on booking creation, payment order, and refunds.
- [x] Error handler: consistent `{ success: false, message, code, errors?, requestId }`, no stack traces or internals in production, `X-Request-Id` correlation header.
- [x] Logging redacts passwords, tokens, cookies, full card data, and masks email/phone PII (`services/logger.js`); query strings omitted from HTTP logs. Log retention target: 30 days hot logs / 90 days compressed in Phase 9 hosting, `AuditLog` retained per financial/legal compliance window.
- [ ] File uploads: allowlist MIME by sniffing (not extension), size cap, random object names, private storage, malware scan for KYC, EXIF stripping, signed short-lived URLs (fleet image upload sanitization, magic-byte validation, EXIF/XMP/COM/tEXt stripping, UUID keys, `nosniff`, and HMAC signed URLs built in P4-09; KYC storage & malware scanning pending Phase 7).
- [x] No `dangerouslySetInnerHTML` with user content (0 usages verified across `frontend/src`).
- [x] Dependency lockfiles committed; `npm audit` clean on production deps (`frontend` 0 vulns after `npm audit fix`; `Backend --omit=dev` 0 vulns; dev-only `nodemon` transitive `minimatch` moderate tracked); CI automation pending Phase 8.
- [ ] Secret scanning enabled on the repo; `.env` never committed (`.env` gitignored and local secret scan found `0` matches in `Backend/` and `frontend/`; CI secret scanning pending Phase 8; **rotation procedure:** rotate `JWT_SECRET`, `JWT_REFRESH_SECRET`, `STORAGE_SIGNING_SECRET`, `RAZORPAY_*`, and `MONGO_URI` quarterly or immediately on suspected compromise, update secrets manager, recycle server processes, and confirm old tokens invalidate).
- [x] Graceful shutdown (`SIGINT`/`SIGTERM` stops hold-expiry timer and drains HTTP server), DB connection error fail-fast (`validateEnv` + `connectDB`), and `/api/health` readiness endpoint.
- [ ] Staging environment isolated from production data; no production dumps in dev.
- [ ] Baseline DAST scan (e.g. OWASP ZAP) on staging; high findings fixed or accepted with an owner (local `tests/test_security.py` + `security.test.js` green; live staging scan pending Phase 9 deploy).
- [ ] Access review: only required staff have admin/database/gateway access; offboarding process exists.

---

## 4. Payments and money controls

- [x] Licensed gateway only; AutoSphere never stores PAN/CVV or raw card data (Razorpay Checkout modal in test mode; card inputs removed).
- [x] Server creates the order from the stored booking price snapshot; client amount is rejected (`400`).
- [x] Payment success verified by signature **and** webhook; webhook signature verified against the raw body (`express.raw` + `timingSafeEqual`).
- [x] Webhook idempotency: store provider event id (`rawEventIds`), ignore duplicates, tolerate out-of-order delivery.
- [x] Booking/payment state transitions are monotonic and audited (`statusHistory`).
- [x] Refunds require admin role, reason, amount validation (≤ captured), and idempotency (`Idempotency-Key`).
- [ ] Reconciliation job compares gateway settlements with the Payments collection (Phase 4/9).
- [ ] Chargeback/dispute runbook with evidence pack (booking, agreement, KYC check, logs) (Phase 9/10).
- [ ] Merchant KYC completed with the gateway; payout bank account verified (Phase 9 before live mode).
- [x] Test mode and live mode keys separated by environment; live keys blocked while `RAZORPAY_MODE=test` (Phase 3 lock).
- [x] Currency INR, amounts stored in integer paise (`amountPaise`) alongside INR rupees to avoid float errors.
- [ ] Deposit/authorization handled explicitly; release/refund recorded (Phase 3 discloses deposit separately; pickup/authorization settlement in Phase 7/10).

---

## 5. Privacy and data protection (India DPDP Act 2023 orientation)

**Data inventory** — fill this in and keep it accurate; the privacy policy must match it.

| Data | Purpose | Required? | Retention | Shared with |
| :-- | :-- | :-- | :-- | :-- |
| Name, email, phone | Account, booking communication | Yes | Account life + statutory period | Email/SMS provider |
| Password hash | Authentication | Yes | Account life | — |
| Driver's license, ID | Eligibility, legal compliance, handover | Yes | Define; delete after rental + statutory window | Verification vendor (if any) |
| Booking history, vehicle | Service delivery, disputes | Yes | Statutory/accounting period | Payment gateway, insurer |
| Payment metadata (no card data) | Payment, refunds, accounting | Yes | Statutory period | Gateway |
| Support messages | Support | Yes | Defined period | — |
| Analytics/device data | Product improvement | Consent | Defined period | Analytics provider |
| Consent records (version, time, IP) | Proof of consent | Yes | As long as processing + statutory | — |

**Controls**

- [x] Notice at collection: what, why, how long, who it is shared with, how to withdraw/delete (`Legal.jsx` `/privacy` + `GET /api/legal/config`).
- [x] Consent is free, specific, informed, unambiguous; separate checkboxes for Terms and Privacy; no pre-ticked boxes (`Signup.jsx`).
- [x] Store consent version, timestamp, IP/user agent, and the policy version accepted (`User.consents[]`).
- [x] Purpose limitation: KYC documents are not used for marketing; analytics data is not joined to KYC.
- [ ] Data minimization: no ID upload until it is actually required for a confirmed booking (currently user-initiated from Dashboard KYC Vault; booking-stage gating optional pre-launch).
- [x] Retention schedule implemented as a scheduled job; legal hold for disputes (`kycService.js` `purgeExpiredKycDocuments` skips users with active/disputed bookings).
- [x] Data subject rights: access/export, correction, deletion, grievance — self-service `GET /api/auth/me/export` & `DELETE /api/auth/me` + `Dashboard.jsx` UI + grievance SLA in `legalConfigService.js`.
- [x] Account deletion: soft delete with anonymization, blocked while active bookings/unpaid balances exist (with a clear `409` message).
- [ ] Breach response: detection, containment, assessment, notification to the Data Protection Board and affected users per applicable rules, post-mortem (Phase 9/10 runbook).
- [ ] Processors: DPAs with gateway, email/SMS, hosting, storage, analytics; cross-border transfer documented (pre-launch legal review).
- [x] Encryption in transit (TLS 1.2+ in prod) and at rest for KYC documents (`AES-256-GCM` in `kycService.js`).
- [x] Access to KYC is role-restricted and logged; no public URLs (`/api/admin/kyc/:id/document` streams decrypted bytes only to admins and writes `AuditLog`).
- [x] Grievance officer / Data Protection Officer contact published, with response timelines (`legalConfigService.js` + `Legal.jsx`; replace placeholders before launch).
- [x] Children/minors: service restricted to 18+/21+; do not knowingly collect minors' data (`Terms` 21+ eligibility).
- [x] Cookie banner blocks non-essential scripts until consent; withdrawal is as easy as consent (`CookieBanner.jsx` + `Footer.jsx` `"Cookie Preferences"`).

---

## 6. Consumer, rental, and motor-vehicle disclosures

- [x] Legal entity name, registered address, support email, phone, and grievance officer displayed (`Legal.jsx`, `GET /api/legal/config`; placeholders flagged for CA/counsel sign-off).
- [x] Terms of Service: eligibility, license requirement, booking confirmation, payment, deposit, cancellation, late return, fuel, mileage, damage, fines, liability, indemnity, governing law, dispute resolution (drafted in `Legal.jsx`; counsel review before launch).
- [x] Rental agreement generated per booking with vehicle, registration, dates, locations, price breakdown, deposit, and accepted terms (`GET /api/bookings/:id/agreement` + `MyBookings.jsx`).
- [x] Cancellation/refund policy matches code exactly (cutoffs, fees, deposit release timing, gateway timelines).
- [x] Price display: inclusive/exclusive of taxes and fees stated before payment; no drip pricing.
- [x] Insurance: what is covered, exclusions, excess/deductible, how to claim (`Legal.jsx` `/rental-agreement`).
- [x] Damage process: inspection, photo evidence, estimate, deduction from deposit, dispute path.
- [ ] Vehicle legality: registration, fitness, insurance, permit where applicable, PUC; maintained per vehicle (operational fleet records before launch).
- [x] Driver eligibility: minimum age, valid license, tenure; verification before handover.
- [x] Prohibited use (racing, off-roading, subletting, driving under influence) stated.
- [x] Traffic fines, tolls, and impoundment responsibility stated.
- [x] Complaint/grievance escalation with timelines.
- [x] Accessibility statement and contact (`Legal.jsx` `/accessibility` + `Footer.jsx` + `Dashboard.jsx`).
- [x] Advertising claims (e.g. "Prestige Member", "Elite Platinum") must be backed by a real program or removed (removed in Phase 6).

---

## 7. Tax, invoicing, and records

- [ ] Confirm GST treatment and rate for self-drive vehicle rental with a CA; make it configurable, not hardcoded.
- [ ] Invoice fields: legal name, address, GSTIN, invoice number, date, HSN/SAC, taxable value, tax rate/amount, total, place of supply.
- [x] Invoice numbering is sequential and collision-safe under concurrency (`Counter` + unique `Invoice.invoiceNumber`).
- [ ] Credit notes for refunds/cancellations.
- [ ] Records retention per tax law; backups included.
- [ ] Payment gateway fees and settlement reconciliation recorded.
- [ ] No fake invoices or test transactions in production reporting.

---

## 8. Operational security

- [ ] Production secrets in host secret manager, not `.env` in the repo or build logs.
- [ ] Separate credentials per environment; least-privilege database user.
- [ ] Admin access via named accounts, MFA, and audit logs; no shared admin login.
- [ ] Backups: automated, encrypted, retention defined, restore tested and timed.
- [ ] Monitoring: uptime, 5xx rate, latency, payment webhook failures, DB connections; alerts to a monitored channel.
- [ ] Incident runbook: severity levels, on-call, customer communication templates, regulator notification steps.
- [ ] Vulnerability disclosure contact and policy.
- [ ] Vendor inventory with owners and renewal/exit plan.
- [ ] Domain email authentication: SPF, DKIM, DMARC.
- [ ] No production data in local/dev; anonymize any imported dataset.

---

## 9. Launch gates (security + legal)

Public signups stay closed until all are true:

1. Real auth with verification and rate limits; no mock session path.
2. All routes covered by the authorization matrix; IDOR tests pass.
3. Real gateway live mode, verified webhooks, refunds tested; no simulated payment route.
4. KYC storage private, encrypted, access-logged, retention job live.
5. Terms, Privacy, Refund/Cancellation, Rental Agreement, Cookie policy published and consistent with code.
6. Consent capture with versioning; cookie consent blocks non-essential scripts.
7. Legal entity, GSTIN, support, grievance officer published.
8. Backups restore tested; incident and refund runbooks written.
9. Security scan highs resolved; dependency audit clean or accepted with owners.
10. Lawyer and CA sign-off recorded in `.agent/decision.md`.

---

## 10. Status snapshot (2026-12-12)

| Area | Status | Notes |
| :-- | :-- | :-- |
| Real authentication | Done (dev/test; staging pending) | Phase 1 complete: real register/login/logout/refresh/reset/verify, memory access token + `httpOnly` refresh cookie, rate limit & lockout |
| Route authorization | Done (API core + Admin) | Contact GET/PATCH, `/api/admin/*`, IDOR-free booking routes, and authenticated payment/refund/invoice routes protected |
| Payment integrity | Done (test mode) | Simulated `/charge` deleted; Razorpay test-mode orders, HMAC verify, raw-body webhook idempotency, reconciliation view, and refunds tested |
| Input validation | Done (Zod) | Central `Backend/validators/*.js` schemas with `.strict()` rejection of unknown money/role/status fields across all routes |
| CORS/headers/rate limits | Done (local; TLS/ZAP staging pending) | `CLIENT_ORIGIN` CORS allowlist (no `*`), `helmet` + CSP + prod HSTS, `Retry-After` & `RateLimit-*` global/endpoint rate limits |
| Secrets management | Partial | `.env` gitignored, `validateEnv.js` rejects weak/matching secrets, rotation procedure documented, 0 matches on local secret scan |
| Admin media & audit | Done (fleet/audit) | Sanitized fleet uploads (magic-byte sniffing, 5 MB cap, metadata stripped, HMAC signed URLs) + redacted `AuditLog`; KYC storage pending Phase 7 |
| Privacy policy / Terms | Open | Links point to `/faq`; no real pages |
| Consent capture | Open | Single combined checkbox, not recorded |
| Invoicing/GST | Partial (test mode) | Atomic sequential invoices & HTML/print receipts implemented; CA GST rate & real GSTIN pending Phase 7 |
| Logging/monitoring | Partial | Structured JSON logger with `X-Request-Id` & PII/token redaction + central 404/error handler; external APM/log shipping pending Phase 9 |
| Backups/restore | Open | Atlas backups not configured/verified |
| Tests/CI | In progress | `pytest` (76 tests) + Backend Node tests (21 tests) + Playwright verification passing locally; GitHub Actions CI pending Phase 8 |

Update this table as phases complete. A control is `Done` only when it is implemented, tested, and verified in staging.
