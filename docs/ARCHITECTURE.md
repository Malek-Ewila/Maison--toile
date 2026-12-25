# Architecture

Maison Étoile is a Next.js 16 App Router application backed by MySQL. Guest pages
and staff workspaces render on the server; mutations run through server actions and
typed domain modules. This document describes the implemented system and the
constraints that keep booking data consistent.

## System shape

- **Presentation:** `src/app/` contains guest, booking, staff and admin routes.
  `src/components/` holds editorial UI primitives and feature forms. Styling and
  design tokens live in `src/app/globals.css`.
- **Domain modules:** `src/modules/` is the business layer. Modules receive the
  Drizzle database or a transaction and enforce validation, pricing, occupancy,
  authorization and audit rules.
- **Persistence:** `src/db/schema/` defines the Drizzle MySQL schema. `drizzle/`
  contains the generated SQL migration. `src/db/index.ts` creates the shared MySQL
  pool and Drizzle client.
- **Content:** `src/content/catalog.ts` is the source of truth for the seeded
  eighteen rooms, room types, base rates and example offer/rule. `src/content/room-photos.ts`
  defines the curated local photo set.
- **Auth:** `src/lib/auth.ts` configures Better Auth for staff. `src/lib/staff-session.ts`
  provides server-side session and role checks. Guest access uses a signed HMAC token
  in `src/modules/guest-access/token.ts` and `src/lib/guest-access.ts`.
- **Scripts:** `scripts/` contains guarded migration, seed, inspection, test-database
  and E2E scripts. They share `src/db/config.ts` for connection and TLS resolution.

Next.js Cache Components is intentionally disabled in `next.config.ts`: staff routes
read the session cookie on every request and must render per request.

## Routes

### Guest and booking surfaces

| Route | Responsibility |
| --- | --- |
| `/` | Editorial home with stay search, house story and selected rooms |
| `/rooms` | Active room types with optional live availability and exact pricing |
| `/rooms/[slug]` | Room detail, gallery, policy, quote breakdown and stay search |
| `/rooms/[slug]/book` | Guest details form; rechecks availability and creates a hold |
| `/booking/[reference]` | Private booking view, hold countdown, demo checkout and cancellation request; confirmed stays redirect to confirmation |
| `/booking/[reference]/confirmation` | Confirmation summary, copyable reference and cancellation request section |
| `/lookup` | Reference + matching guest email lookup that issues the signed guest cookie |

### Staff and administration surfaces

All staff routes live under `/staff` and require a signed-in, active staff account.

| Route | Access | Responsibility |
| --- | --- | --- |
| `/staff/login` | Public | Staff sign-in; development-only demo account fillers |
| `/staff` | Staff | Today's arrivals, departures, in-house stays and pending cancellation requests |
| `/staff/calendar` | Staff | Room rack across configurable nights with reservation, hold, stay and block states |
| `/staff/bookings` | Staff | Search by reference, guest name, phone or email with status filter |
| `/staff/bookings/new` | Staff | Phone booking, confirmed immediately with no payment rows |
| `/staff/bookings/[id]` | Staff | Reservation detail, snapshots, payments, cancellation review and permitted actions |
| `/staff/cancellations` | Staff | Pending cancellation queue and recent decisions |
| `/staff/admin` | Admin | Inventory, pricing, activity and quick-link overview |
| `/staff/admin/rooms` | Admin | Room types, base-rate matrices and physical rooms |
| `/staff/admin/rates` | Admin | Base rates and non-overlapping date-range rate rules |
| `/staff/admin/offers` | Admin | Percentage offers, eligibility windows and room-type links |
| `/staff/admin/blocks` | Admin | Create and release room blocks |
| `/staff/admin/reports` | Admin | Stay-date occupancy, blocked nights and net room revenue reports |
| `/staff/admin/activity` | Admin | Searchable, filterable attributed audit log |

`src/proxy.ts` rewrites requests arriving on `STAFF_HOST` into `/staff/*` (for
example `staff.localhost`). It skips API routes, Next.js assets and paths with a
file extension. The proxy only routes; authorization always happens in server-side
layouts, pages and services.

### API

`src/app/api/auth/[...all]/route.ts` exposes the Better Auth HTTP handler.

## Data model

Drizzle defines 20 application tables across six areas; Drizzle adds its
`__drizzle_migrations` metadata table, giving 21 tables after migration.

| Area | Tables |
| --- | --- |
| Auth | `user`, `session`, `account`, `verification` |
| Catalogue | `room_types`, `rooms`, `room_photos` |
| Pricing | `room_type_base_rates`, `rate_rules`, `rate_rule_rates`, `offers`, `offer_room_types` |
| Inventory | `room_blocks`, `room_occupancy` |
| Booking | `reservations`, `reservation_nights`, `payments`, `cancellation_requests` |
| Governance | `audit_logs`, `settings` |

### Integrity invariants

- **Single room-night owner:** `room_occupancy` is keyed by
  `(room_id, stay_date)`. A CHECK constraint requires exactly one of
  `reservation_id` or `room_block_id`; occupancy foreign keys use `RESTRICT` so an
  owned night cannot disappear with a parent row. This primary key is the final
  no-double-booking boundary.
- **Exact guest-count pricing:** `room_type_base_rates` and `rate_rule_rates` are
  keyed by matrix/rule and exact `guest_count` with positive-rate checks. A
  `rate_rules` date range is half-open `[start_date, end_date)`.
- **Immutable nightly snapshots:** every reservation night has a
  `reservation_nights` row storing base rate, discount, net rate, and snapshots of
  applied rate-rule and offer names. A CHECK enforces `net = base - discount`.
- **Reservation consistency:** status is one of `pending_payment`, `confirmed`,
  `checked_in`, `checked_out`, `cancelled` or `expired`; source is `online` or
  `phone`. CHECK constraints enforce date order, non-negative amounts,
  `total = subtotal - discount + fees`, valid deposit rate and
  `deposit_due <= total`. References are unique, high-entropy `ME-...` strings.
- **Payments:** `payments.provider` defaults to `demo`; `provider_ref` and
  `idempotency_key` are unique; status is `pending`, `succeeded`, `failed` or
  `exception`.
- **Cancellation lifecycle:** `cancellation_requests.status` is `submitted`,
  `approved` or `declined`. A CHECK constraint requires submitted rows to have no
  review fields, declined rows to carry reviewer/time/reason, and approved rows to
  additionally carry a refund decision, non-negative amount and
  `refund_status = recorded_not_processed`.
- **Audit actors:** `audit_logs` actors are `staff`, `system` or `guest`; staff rows
  must carry a user id.
- **Settings:** `settings` is keyed by string key. `booking` and
  `cancellation_policy` JSON values are validated by Zod schemas in
  `src/modules/settings/booking-policy.ts`.

Money is integer minor units (piastres); stay dates are `DATE` strings in
`YYYY-MM-DD`; timestamps are UTC; the hotel timezone is stored in booking settings
as `Africa/Cairo`.

## Authentication and authorization

- **Staff identity:** Better Auth email/password with the Drizzle MySQL adapter.
  Public sign-up is disabled (`disableSignUp: true`); accounts are provisioned by
  the seed script. The credential password policy is 10–128 characters and session
  lifetime is 12 hours.
- **Roles and active status:** `user.role` (`receptionist | admin`) and `user.active`
  are additional Better Auth fields with `input: false`, so clients can read but
  never set them. Inactive users cannot create sessions; existing sessions are
  treated as signed out.
- **Guards:** `getStaffSession()` validates the session and active role.
  `requireStaff()` redirects unauthenticated requests to `/staff/login`;
  `requireAdmin()` redirects receptionists to `/staff?forbidden=admin`. Every staff
  and admin service mutation re-checks the acting staff member server-side.
- **Trusted origins:** `src/lib/env.ts` validates origins and, outside production,
  adds the `localhost` / `127.0.0.1` alternate spelling. Extra origins can be supplied
  through `BETTER_AUTH_TRUSTED_ORIGINS`.
- **Guest access:** guests have no accounts. `me_guest_access` is an HTTP-only,
  SameSite=Lax cookie (Secure in production) with a 7-day TTL. Its HMAC-SHA256 token
  contains `{v, rid, ref, iat, exp}` — no guest PII — and is signed with a
  purpose-separated key derived from `BETTER_AUTH_SECRET`. Verification checks the
  token's reservation id and reference against the loaded reservation. Missing or
  invalid access shows a privacy-preserving gate that reveals no booking details.
- **Guest lookup:** `/lookup` matches reference + email server-side. Success issues or
  refreshes a cookie scoped to that one reservation; failure reveals nothing.

## Booking lifecycle and room integrity

1. **Search:** `searchAvailability` releases due expired holds lazily, then checks
   active room types and rooms for free room-nights and returns availability plus
   exact quotes.
2. **Hold:** online booking creates a `pending_payment` reservation with immutable
   reservation/night snapshots, occupancy rows and audit rows. The hold duration
   comes from the seeded booking setting (15 minutes). Reloads and retries never
   extend a hold.
3. **Expiry:** `releaseExpiredHolds` deletes occupancy rows for holds where
   `hold_expires_at <= now`, marks the reservation `expired` and writes a system
   audit row. It runs lazily before availability, hold creation, payment settlement
   and when an overdue booking view loads.
4. **Deposit and confirmation:** a demo deposit provider is called without holding a
   reservation lock, then settlement runs under a row lock. Only a `succeeded`
   payment made before expiry while the reservation is still `pending_payment`, with
   complete room-night ownership, confirms the booking. Failed/pending/errored
   attempts do not extend the hold. Late, expired or ownership-lost successes are
   recorded as `exception` payments and never confirm.
5. **Check-in / check-out:** staff can check in a `confirmed` stay that still owns
   all nights and check out a `checked_in` stay. Both transitions keep occupancy and
   write audit rows.
6. **Modification:** staff can modify a `pending_payment` or `confirmed` stay before
   check-in. In one transaction it locks the target room and re-prices the new stay,
   replaces nights and occupancy, updates totals and writes an audit row. Any
   conflict or validation failure rolls back completely; payment rows are preserved.
7. **Cancellation:** see the rules below.

Room blocks use the same occupancy table. Creating a block checks conflicts against
reservation- and block-owned occupancy, then inserts the block and its nights
atomically. Releasing a block removes only block-owned nights and the block.

## Pricing and offers

Pricing is computed in `src/modules/pricing/pricing.ts` using integer piastres:

- Each night uses the exact `guest_count` base matrix row. Date-range rule matrices
  override base prices inside `[start_date, end_date)`.
- At most one offer applies: the single best eligible percentage offer for the room
  type, check-in window, minimum nights and active state. Offers never stack.
- Percentage calculations round half-up to whole piastres and never reduce a rate or
  discount below zero. Taxes/fees are added only when enabled in booking settings;
  the demo defaults disable them and set fees to zero.
- The default booking settings are a 25% deposit, 15-minute hold, online
  auto-confirm enabled, EGP only, no fees, timezone `Africa/Cairo`.
- Quotes snapshot the deposit rate, cancellation-policy text, offer name and applied
  rule names. Reservation summaries render saved snapshots rather than current rates
  or offers, so later admin edits never rewrite existing bookings.
- Rate-rule creation locks the room type and rejects overlapping ranges for that room
  type; concurrent creations are serialized by the lock.

## Payments and refunds

`src/modules/payments/provider.ts` defines a provider boundary; the shipped adapter
is deterministic demo-only. `deposit.ts` creates a pending payment with a unique
idempotency key, invokes the provider, and settles under a reservation lock. Guest
checkout (`guest-checkout.ts`) derives idempotency keys from the reservation id and
a server-supplied attempt UUID.

No real payment gateway is integrated and no card data is collected. Refund
decisions are recorded on cancellation rows with `refund_status =
recorded_not_processed`; payments are never automatically modified or refunded.

## Cancellations

- A guest cancellation request requires a reason. Submitting it does not change the
  reservation, occupancy or payments. Duplicate pending requests are rejected.
- Active staff (receptionist or admin) may approve or decline a submitted request
  with a staff reason and refund decision (`none`, `partial` or `full`).
- Approval cancels the reservation, releases occupancy, records the refund decision
  and amount as `recorded_not_processed`, writes an audit row and leaves payment rows
  untouched. Decline preserves the reservation and occupancy.
- Direct staff cancellation is refused while a submitted guest request exists.
  Otherwise it records an approved staff-initiated cancellation, releases occupancy,
  records the refund decision and preserves payment rows.

## Administration and reporting

- Admin mutations validate a complete rate matrix for guest counts
  `1..maxGuests`, unique slugs/labels, non-overlapping rules per room type and offer
  fields (`0 < discountPercent <= 100`, `minNights >= 1`, valid date window and at
  least one linked room type).
- Reducing `maxGuests` below the guest count of an active reservation is blocked;
  obsolete matrix rows are pruned when the limit drops. A room's type cannot change
  once it has reservation or occupancy history. Deactivation leaves existing
  reservations and snapshots valid.
- Reports read `reservation_nights` snapshots for `confirmed`, `checked_in` and
  `checked_out` reservations only. Pending holds, expired/cancelled stays and blocks
  are excluded from booked revenue; blocked nights are reported separately.
  Occupancy is computed against active rooms in active room types × nights. Report
  ranges are capped at 366 nights.
- Admin and staff mutations write `audit_logs` rows in the same transaction with
  actor attribution. Activity search escapes SQL wildcard characters and lists
  newest entries first.

## Database transport, TLS and time

Connection resolution lives in `src/db/config.ts` and is shared by the app pool,
Drizzle Kit and scripts:

| `DATABASE_URL` host | Transport | Verification |
| --- | --- | --- |
| `localhost` / `127.0.0.1` / `::1` | Loopback development only; no TLS | Refused when `NODE_ENV=production` |
| `*.railway.internal` | Railway private network (WireGuard-encrypted) | Public key retrieval allowed only for this private path; no `DATABASE_SSL_CA` needed |
| Any public host | TLS 1.2+ with pinned `DATABASE_SSL_CA` | `rejectUnauthorized: true`; missing/invalid CA fails closed |

There is no setting that disables certificate verification. MySQL auto-generated
server certificates do not include a matching DNS SAN, so hostname identity matching
is disabled (`verifyIdentity: false`) while certificate-chain verification against
the pinned CA remains enabled.

Every pooled connection sets `time_zone = '+00:00'`, and mysql2 uses `timezone: "Z"`.
This keeps MySQL `DEFAULT now()` values and application-supplied `Date` objects
aligned in UTC — essential for hold expiry and booking deadlines.

## Notable decisions

- The schema was created in one initial migration and reused across all feature
  areas; later features added services and UI without altering production tables.
- Booking integrity lives in database constraints plus transactional domain services,
  not client state.
- Snapshot rows protect historical reservation prices from later catalogue edits.
- Refunds are recorded, never executed; payment integration is deliberately deferred.
- `src/db/config.ts` is the single connection/TLS policy shared by runtime and
  operational scripts.
