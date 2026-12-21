# AGENTS.md — AutoSphere working rules

This file is the entry point for any AI agent (or new developer) working on AutoSphere.

## Read in this order

1. `implementation_plan.md` — what to build, in what order, and what "done" means.
2. `.agent/context.md` — stack, routes, models, commands, known traps.
3. `.agent/decision.md` — decisions already made and open questions. **Do not reverse an accepted decision without superseding it.**
4. `.agent/security-legal.md` — security baseline and launch gates.
5. `Document/design_style_guide.md` — only when touching UI.

Do not start by scanning the whole repository. These files exist so you don't have to.

## Current priority

The app is a prototype with real marketing UI, a partially real API, and **fake auth, fake payments, and a mock dashboard**. Work is fix-first:

**Phase 0 → 1 → 2 → 3 → 4 → 5/6/7 → 8 → 9**, with Phase 10 continuous.

- Do not add growth features (Phase 11) before the launch gate.
- Do not build on a fake flow. Remove or hide it, or fix it.
- Do not skip a P0 task to work on something more interesting.

## Non-negotiable rules

1. **Server owns money, identity, availability.** Never trust client `amount`, `totalPrice`, `userId`, `role`, `paymentStatus`, or booking status. Derive from the token and database.
2. **No fake user-facing behavior.** No sample bookings in a real account, no social buttons that skip auth, no "payment successful" without a gateway.
3. **Authorization on every route.** Public only where intentionally public. Use `protect` + `authorize(...)`. Contact inbox, refunds, users, and stats are admin-only.
4. **Validate every input** server-side. Reject unknown fields on sensitive objects. Return correct status codes.
5. **INR is canonical.** Format with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`.
6. **Dates are UTC in storage**, formatted explicitly at the edge.
7. **No new dependency without a logged decision.** Check `package.json` first; the project is deliberately small.
8. **No secrets in code, logs, docs, or commits.** `.env` is ignored; use `.env.example`.
9. **Match existing conventions:** CommonJS backend, JSX + hooks frontend, Tailwind utilities, `lucide-react`, default exports for pages.
10. **Do not commit** unless the user asks. Do not push, deploy, or run destructive commands.

## Log decisions

Every non-obvious choice goes in `.agent/decision.md` using the ADR template there. This includes:

- provider/dependency choices,
- schema, API, or state-machine changes,
- auth/security approach,
- business rules (pricing, cancellation, deposits, taxes, eligibility),
- accepted debt with a removal condition.

If code and the decision log disagree, fix one immediately. Never log secrets or personal data.

## Documentation upkeep

Update in the same change:

| Changed | Update |
| :-- | :-- |
| Routes, models, commands, structure | `.agent/context.md` |
| Any decision or provider | `.agent/decision.md` |
| Security/legal control status | `.agent/security-legal.md` |
| Task completion or scope | `implementation_plan.md`, `Document/progress_tracker.md` |
| UI tokens/components | `Document/design_style_guide.md` |

## Commands

```bash
cd Backend && npm install && npm run dev     # http://localhost:5000
cd frontend && npm install && npm run dev    # http://localhost:5173
cd frontend && npm run build
pytest tests/ -v --base-url http://127.0.0.1:5000   # needs a running, seeded backend
```

Backend requires `MONGO_URI` and `JWT_SECRET`. If MongoDB is unavailable, say the backend is unverified — do not assume it works.

## Definition of done

- Acceptance criteria met, including an exercised failure path.
- Server-side validation and authorization for anything new.
- Relevant build/test command run and reported honestly.
- No mock data, debug logs, dead code, or secrets added.
- Decision log and plan updated.
- If UI changed and you did not view it, say it was not visually verified.

## Known traps

See `.agent/context.md` §9. Highlights: `Vehicle.location` does not exist, bookings default to `Confirmed`, and two HTTP clients coexist. (Phase 0 removed the forced Google DNS, the import-time debug logs, the `confest.py` typo, the dead `Reservation` model, and the stale `Document/` claims. The server now exits 1 on bad env config, and `GET /api/contact` is admin only.)

## Never touch without explicit instruction

- `.env` files or anything containing real credentials.
- `package-lock.json` by hand (use npm).
- Git history, remotes, deployment configs, or production data.
- Another unrelated feature while fixing a scoped bug.
