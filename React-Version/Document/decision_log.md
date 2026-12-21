# AutoSphere Backend — Decision & Change Log

This log records the architectural decisions, bug fixes, schema/validation adjustments, test suite updates, and checkpoint milestones for the **AutoSphere** Car Rental Booking System backend from the beginning of development through the locked pre-Step 3 baseline.

---

## 1. Environment & Authentication Setup

* **Environment Variables (`.env`) for Auth & Admin Access:** Configured `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the backend `.env` file rather than hardcoding secrets or admin credentials in source files.
* **Registration `500` Error Fix:** Resolved `500` errors during user registration by ensuring `JWT_SECRET` is properly loaded into the environment before signing tokens.
* **JWT & Role-Based Access Control (RBAC):** Enforced bearer-token verification and role checks (`role: "admin"`, `isActive: true`) so administrative endpoints (`POST`, `PUT`/`PATCH`, `DELETE` on `/api/vehicles`) are restricted to authenticated admins while standard/unauthenticated requests receive appropriate `401`/`403` responses.

---

## 2. Database Connectivity & Admin Seeding

* **MongoDB Atlas (`autosphere`) Connection:** Connected the Node.js + Express backend (running on port `5000`) to MongoDB Atlas using the `autosphere` database.
* **SRV DNS Resolution Workaround (`querySrv ECONNREFUSED`):** *Reverted on 2026-12-12.* A forced `dns.setServers(['8.8.8.8', '1.1.1.1'])` call was once added to scripts to get past Windows SRV lookups for Atlas. It is gone from the app: the DNS of the machine or container is the operator's job, not the app's. See ADR-012 in `.agent/decision.md`. If SRV lookups fail, fix the network, use the non-SRV seedlist URI, or run the local Docker Mongo from `docker-compose.yml`.
* **Seeded Admin Account:** Created/promoted an admin user (`isActive: true`, `role: "admin"`) matching `ADMIN_EMAIL` and `ADMIN_PASSWORD` so `admin_session` in `tests/test_api.py` authenticates with HTTP `200` and receives a valid JWT.

---

## 3. Payload Validation, Error Handling & Schema Alignment

* **Malformed JSON & Empty Payload Handling (`400`):** Ensured malformed JSON (such as `entity.parse.failed` / `SyntaxError` on `"{invalid-json"`) and empty payloads on vehicle creation return HTTP `400` cleanly instead of crashing or returning `500`, and updated Express error middleware to return `400 {"message": "Invalid JSON payload"}` without noisy stack traces on expected parse failures while still logging unexpected server errors (`500`).
* **Required `Vehicle` Model Fields:** Aligned test payloads and API expectations with the Mongoose `Vehicle` schema requirements, specifically ensuring `image`, `seats`, `fuelType`, and `transmission` (alongside core fields like `name`, `brand`, `model`, `category`, `year`, `pricePerDay`, and `available`) are provided when creating vehicles.

---

## 4. Mongoose Deprecation Cleanup (`returnDocument: 'after'`)

* **Root Cause Identified:** Located `{ new: true, runValidators: true }` on line 66 of `Backend/controllers/vehicleController.js` inside `updateVehicle`, which triggered Mongoose's deprecation warning for `new: true` in `findOneAndUpdate()` / `findOneAndReplace()`.
* **Controller Fix in `updateVehicle`:** Replaced `{ new: true, runValidators: true }` with `{ returnDocument: 'after', runValidators: true }` and removed the duplicate `new: true` and duplicate `runValidators: true` entries in `controllers/vehicleController.js`.
* **Verification:** Restarted the Node server and confirmed the `[MONGOOSE] Warning` no longer appears in the backend console.

---

## 5. Automated Test Suite (`pytest`) & PRDs

* **Admin Test Payload Fix in `tests/test_api.py`:** Added `seats`, `fuelType`, `transmission`, and `image` to the payload in `test_vehicle_full_crud_lifecycle_with_cleanup`, resolving the prior `400` validation failure after admin login was enabled.
* **Baseline Test Count:** The suite grew from 32 to **40** tests on 2026-12-12. The earlier "32/32" line was misleading: 4 admin tests were skipped because the fixture file name was wrong, and some assertions passed on empty result sets. Both problems are fixed; see section 7.
* **PRD Alignment:** Created an updated **AutoSphere — Car Rental Booking System PRD** (v2.0) in Google Docs aligning the specification with the actual React + Node.js/Express + MongoDB Atlas stack, the locked 32/32 test baseline, and upcoming Step 3 work.

---

## 6. Current Checkpoint & Next Milestone

* **Checkpoint Status:** Backend server, MongoDB connection through `MONGO_URI` (local Docker or Atlas), JWT/RBAC auth, vehicle CRUD/search, `400` validation/malformed-JSON handling, `returnDocument: 'after'` update in `controllers/vehicleController.js`, and **40** passing `pytest` tests are in place.
* **Next Milestone:** Phase 1 of `implementation_plan.md` — replace the fake frontend auth with real API auth. Payments stay simulated until Phase 3; do not describe them as done.

---

## 7. Corrections (2026-12-12)

* **Dead model removed:** `Backend/models/Reservation.js` was never imported. Deleted; `Booking` is the only booking model.
* **Boot-time config check:** `Backend/config/validateEnv.js` now stops the server with a clear message when `MONGO_URI` or `JWT_SECRET` is missing, or when `JWT_SECRET` is shorter than 32 characters (P0-02).
* **Contact messages are admin only:** `GET /api/contact` returned every message — name, email, phone — to anyone. It now needs a valid token with role `admin`. `POST /api/contact` stays public (P0-07 uncovered this).
* **Fake DNS override removed:** see the reverted SRV bullet in section 2.
* **Tests no longer pass on empty data:** vehicle and search tests now require a seeded catalog and fail with an instruction to run `npm run seed`. New negative cases: duplicate email `409`, missing phone `400`, unknown email `401`, wrong token signature `401`, and contact read `401`/`403`.
* **Search filters that do not exist:** `transmission`, `seats` and `available` are still ignored by `POST /api/vehicles/search`, so their tests were removed instead of keeping assertions that passed for the wrong reason. This is now a Phase 2 item.