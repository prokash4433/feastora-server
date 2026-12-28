# Tests

Layout follows `feastora-docs/testing-strategy.md`:

| Folder         | Contents                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------- |
| `unit/`        | services, utils and business rules without HTTP                                              |
| `integration/` | request-level tests against the Express app (supertest-style)                                |
| `factories/`   | `createUser(role)`, `createPackage(...)`, `createBooking(...)` builders shared by every test |

Runner: `npm test` → `tsx --test "tests/unit/**/*.test.ts"` (Node's built-in
`node:test`, no extra dependency). Tests are type-checked by
`tsconfig.json` and excluded from `dist/` by `tsconfig.build.json`.

## Ad-hoc verification probes (payments)

Two scripts in `scripts/` exercise the Stripe integration without needing
Stripe credentials; both clean up after themselves:

| Script                         | What it proves                                                                                                                  | Run                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `payments-flow-probe.ts`       | Service layer against real MongoDB: ownership 403, `BOOKING_NOT_CONFIRMED` (payable from `Confirmed`), `ALREADY_PAID`, server-computed amount (`pricePerPerson × guestCount`, minor units), 503 `PAYMENTS_NOT_CONFIGURED`, `SESSION_BOOKING_MISMATCH` | `npx tsx scripts/payments-flow-probe.ts`                         |
| `webhook-probe.ps1`            | Boots the API on a spare port with a known `STRIPE_WEBHOOK_SECRET` and posts real HMAC-signed bodies: valid → 200, wrong key → 400 `INVALID_SIGNATURE`, tampered body → 400, missing header → 400, unauthenticated checkout → 401 | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\webhook-probe.ps1` |

Still requiring Stripe test keys (see the delivery report): an actual card
payment on `checkout.stripe.com` and the resulting `checkout.session.completed`
webhook flipping a booking to `Paid`.
