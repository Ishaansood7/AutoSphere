# AutoSphere — Deployment, Observability & Operations Runbook

> Covers Phase 9 (`P9-01`–`P9-10`). Replace all `<placeholder>` domain/account values with live infrastructure details before public launch.

---

## 1. Environment Matrix (`P9-01`)

| Variable | `development` | `staging` | `production` |
| :-- | :-- | :-- | :-- |
| `NODE_ENV` | `development` | `production` | `production` |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/autosphere` | Atlas `autosphere_staging` | Atlas `autosphere_prod` |
| `CLIENT_ORIGIN` | `http://localhost:5173` | `https://staging.autosphere.example.com` | `https://autosphere.example.com` |
| `TRUST_PROXY` | unset | `1` | `1` |
| `RAZORPAY_MODE` | `test` | `test` | `live` (only after merchant KYC) |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Local 32+ char dev secret | Secrets Manager (distinct) | Secrets Manager (distinct) |
| `KYC_ENCRYPTION_KEY` | Derived from `JWT_SECRET` | Dedicated 32+ byte secret | Dedicated 32+ byte secret |
| `MONGO_MAX_POOL_SIZE` | `20` | `20` | `30` |
| `ALERT_WEBHOOK_URL` | unset | Staging Slack/Webhook | PagerDuty / Ops Slack Webhook |

---

## 2. Hosting & Health Checks (`P9-02`, `P9-03`)

- **Backend (`Backend/Dockerfile`):** Runs as non-root `node` user on Node 22 Alpine, exposes `5000`, uses `GET /api/health` (`200` when MongoDB `readyState === 1`, `503` when degraded) for container & load-balancer readiness, and handles `SIGINT`/`SIGTERM` by stopping background jobs, draining HTTP connections, and closing Mongoose within a 10-second timeout.
- **Frontend (`frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/vercel.json`):** Static Vite bundle served over HTTPS with SPA fallback (`index.html`), `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`, `no-cache` on `/index.html`, and `X-Frame-Options: DENY` / `nosniff` / `Referrer-Policy`.

---

## 3. Production Database Security (`P9-04`)

1. Dedicated MongoDB Atlas cluster with TLS 1.2+ required.
2. Least-privilege application database user (`readWrite` scoped only to the target database, never `atlasAdmin`).
3. Network access restricted via IP allowlist / VPC peering to managed Backend egress IPs.
4. Connection pooling bounded via `MONGO_MAX_POOL_SIZE`, `MONGO_MIN_POOL_SIZE`, `MONGO_SERVER_SELECTION_TIMEOUT_MS`, and `MONGO_SOCKET_TIMEOUT_MS` (`Backend/config/db.js`).

---

## 4. Observability & Alerting (`P9-05`)

- **Structured JSON Logs (`Backend/services/logger.js`):** Emits `X-Request-Id`, status code, duration, and redacted user/IP metadata (never logs query strings, tokens, cookies, or card data).
- **Rolling Metrics & Error Alerts (`Backend/services/observabilityService.js`):** Tracks request counts, `4xx`/`5xx` totals, and average/p95 latency exposed via `GET /api/health`; dispatches throttled webhook alerts (`ALERT_WEBHOOK_URL`, 60-second cooldown per event key) on unhandled `500` errors and startup failures.
- **External Uptime Check:** Configure external monitor (UptimeRobot / Better Stack) against `GET /api/health` every 60 seconds, alerting on non-200 or >2s response time.

---

## 5. Backups & Restore Procedure (`P9-06`)

- **Schedule:** Enable automated daily Atlas cloud snapshots (7-day daily, 4-week weekly retention) plus encrypted `mongodump` archive prior to any schema migration:
  ```bash
  mongodump --uri="$MONGO_URI" --archive=autosphere-backup-$(date -u +%Y%m%dT%H%M%SZ).gz --gzip
  ```
- **Restore Drill:** Restore into an isolated staging/temp database (`--nsFrom` / `--nsTo`), run `GET /api/health` + `GET /api/vehicles` + `npm run test:coverage` against the restored data, and record date/RTO/RPO in `.agent/decision.md`.

---

## 6. Operational Runbooks (`P9-07`)

1. **Deploy:** Merge to `main` triggers CI (`ci.yml`) and staging deploy (`deploy.yml`). Tagging `vX.Y.Z` triggers production release with manual GitHub Environment approval and `/api/health` smoke check.
2. **Rollback:** Re-deploy the previous immutable Docker tag or revert the commit/tag in GitHub and re-run `deploy-production`.
3. **Incident Response:** Check `/api/health`, inspect structured logs by `X-Request-Id`, isolate affected subsystem (DB, Razorpay, SMTP), communicate status to support inbox, and write a post-mortem.
4. **Key Rotation:** Generate new 48-byte hex secrets for `JWT_SECRET` / `JWT_REFRESH_SECRET` / `STORAGE_SIGNING_SECRET`, update host Secrets Manager, recycle Backend instances (invalidating old tokens), and verify `/api/auth/login` + `/api/auth/refresh`. Note: rotating `KYC_ENCRYPTION_KEY` requires re-encrypting active `KycDocument` payloads first.
5. **Payment Outage (Razorpay):** Verify Razorpay status page; `POST /api/payments/order` fails cleanly with `503` without corrupting bookings; once restored, run `GET /api/admin/payments` reconciliation and `POST /api/payments/verify` / webhook replay.

---

## 7. Domain, Email & DNS (`P9-09`)

Before switching SMTP to production domain (`no-reply@<domain>`):
- **HTTPS:** Enforce TLS 1.2+ and HTTP → HTTPS redirects at CDN/load balancer.
- **SPF (`TXT`):** `v=spf1 include:<smtp-provider-spf> ~all`
- **DKIM (`CNAME` / `TXT`):** Publish provider-issued DKIM selector keys.
- **DMARC (`TXT` at `_dmarc.<domain>`):** `v=DMARC1; p=quarantine; rua=mailto:dmarc@<domain>; adkim=s; aspf=s`
