# Maison Étoile

A boutique-hotel booking prototype for a fictional eighteen-room house in Garden City, Cairo.
Built with Next.js App Router, TypeScript, Tailwind CSS, Better Auth, MySQL 8 and Drizzle ORM.

> **Status: Day 1 — Foundation.** This build contains the project foundation only: the database
> schema and migrations, seeded demo catalogue, staff authentication and roles, and the initial
> design system. The booking kernel and every guest/staff workflow arrive in Day 2 and later.

---

## Quick start

**Prerequisites:** Node.js 24+, npm 11+, and MySQL 8.4 (Docker Compose is provided; a local
MySQL 8.4 server works just as well).

```bash
# 1. Install dependencies
npm install

# 2. Configure the environment
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
#    Then replace BETTER_AUTH_SECRET with:
#    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 3. Start MySQL (optional — if you do not already have MySQL 8.4 running)
docker compose up -d

# 4. Create the schema and seed the demo data
npm run db:migrate
npm run db:seed

# 5. Start the app
npm run dev
```

| Surface | URL | Notes |
| --- | --- | --- |
| Guest site | http://localhost:3000 | Editorial Day 1 landing page and design showcase |
| Staff sign-in | http://localhost:3000/staff/login | Always-available local fallback |
| Staff subdomain | http://staff.localhost:3000 | Host-rewritten to `/staff/*` by `src/proxy.ts` |
| Staff front desk | http://localhost:3000/staff | Requires a signed-in, active staff account |
| Administration | http://localhost:3000/staff/admin | Administrators only; receptionists are redirected |

### Demo staff accounts

Created by `npm run db:seed` from the `SEED_*` values in `.env`. Running the seed again is
idempotent and resets both demo passwords to the values in `.env`.

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| Administrator | Amina Saleh | `admin@maisonetoile.example` | `MaisonAdmin!2026` |
| Receptionist | Omar Hassan | `reception@maisonetoile.example` | `MaisonReception!2026` |

These credentials are for local demonstration only. During `npm run dev` the sign-in page shows
two one-click demo buttons; they are not rendered in a production build.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (Next.js core web vitals + TypeScript rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit suite |
| `npm run db:generate` | Generate a Drizzle migration from `src/db/schema` into `drizzle/` |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL` |
| `npm run db:seed` | Idempotently seed staff, catalogue, pricing examples and settings |
| `npm run db:studio` | Open Drizzle Studio |

---

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | `mysql://user:password@host:port/database` |
| `NEXT_PUBLIC_APP_URL` | Yes | Guest-site origin, e.g. `http://localhost:3000` |
| `NEXT_PUBLIC_STAFF_URL` | Yes | Staff origin, e.g. `http://staff.localhost:3000` |
| `STAFF_HOST` | Yes | Host rewritten to `/staff`, e.g. `staff.localhost` or `staff.your-domain.com` |
| `BETTER_AUTH_URL` | Yes | Better Auth base URL (same origin as the auth API) |
| `BETTER_AUTH_SECRET` | Yes | Random secret of at least 32 characters |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Seed only | Demo administrator account |
| `SEED_RECEPTION_NAME`, `SEED_RECEPTION_EMAIL`, `SEED_RECEPTION_PASSWORD` | Seed only | Demo receptionist account |

In development, the `localhost` and `127.0.0.1` spellings of each configured origin are both
trusted by Better Auth. Set `BETTER_AUTH_URL` and `STAFF_HOST` to the real hostnames in a
deployment.

### MySQL notes

- MySQL 8.4 uses `caching_sha2_password`. The app and Drizzle Kit connect with TLS
  (`ssl: { rejectUnauthorized: false }` locally because the server certificate is self-signed).
  Pin a trusted CA in production.
- Every pooled connection sets `time_zone = '+00:00'` and mysql2 uses `timezone: "Z"`. This keeps
  MySQL `DEFAULT now()` values and application-supplied `Date` objects aligned in UTC — essential
  for hold expiry and every other booking deadline. `docker-compose.yml` also starts MySQL with
  `--default-time-zone=+00:00`.
- `docker-compose.yml` matches the credentials in `.env.example`.

---

## What Day 1 includes

### 1. Database schema and migrations

Twenty tables are defined in `src/db/schema/` and applied by `drizzle/0000_init.sql`.

| Area | Tables |
| --- | --- |
| Auth (Better Auth) | `user`, `session`, `account`, `verification` |
| Catalogue | `room_types`, `rooms`, `room_photos` |
| Inventory | `room_blocks`, `room_occupancy` |
| Pricing | `room_type_base_rates`, `rate_rules`, `rate_rule_rates`, `offers`, `offer_room_types` |
| Booking | `reservations`, `reservation_nights`, `payments`, `cancellation_requests` |
| Governance | `audit_logs`, `settings` |

Design decisions baked into the schema:

- **No double booking at the database level.** `room_occupancy` is keyed by
  `PRIMARY KEY (room_id, stay_date)`. A CHECK constraint requires exactly one of `reservation_id`
  or `room_block_id` to be present. Occupancy foreign keys use `RESTRICT` because MySQL forbids
  cascading actions on columns used in CHECK constraints, and because an owned night must never
  vanish with its parent.
- **Pricing by exact guest count.** `room_type_base_rates` and `rate_rule_rates` are keyed by
  `(matrix, guest_count)` with positive-rate checks. `rate_rules` carry the date range
  `[start_date, end_date)`; non-overlap per room type is enforced by the pricing service inside a
  transaction (MySQL has no range-exclusion constraint).
- **Immutable stay snapshots.** `reservation_nights` stores one row per night with
  `base_rate_minor`, `discount_minor`, `net_rate_minor` and a CHECK that `net = base − discount`,
  plus snapshots of the applied rate rule and offer names.
- **Money in integer minor units** (piastres). **Stay dates** are `DATE` strings (`YYYY-MM-DD`),
  **timestamps** are UTC, and the hotel timezone is stored in settings as `Africa/Cairo`.
- **Reservation rules.** Status enum is `pending_payment | confirmed | checked_in | checked_out |
  cancelled | expired`; source is `online | phone`. CHECK constraints cover date order, non-negative
  amounts, `total = subtotal − discount + fees`, deposit rate bounds and `deposit_due ≤ total`.
  Currency defaults to `EGP`, deposit rate is a snapshot column, and the cancellation policy text
  is snapshotted onto each reservation.
- **Payments.** `provider` defaults to `demo`; `provider_ref` and `idempotency_key` are unique;
  status is `pending | succeeded | failed | exception`.
- **Cancellation requests.** Status is `submitted | approved | declined`. One lifecycle CHECK
  enforces: submitted rows have no review fields; declined rows have a reviewer, timestamp and
  non-blank reason; approved rows additionally require a refund decision, a non-negative refund
  amount and `refund_status = 'recorded_not_processed'`. Refunds are recorded only.
- **Audit logs.** Actors are `staff | system | guest`; staff actors must carry a user id.
- **Settings.** `booking` and `cancellation_policy` JSON rows validated by Zod schemas in
  `src/modules/settings/booking-policy.ts`.

### 2. Seed data

`scripts/seed.ts` is idempotent and seeds:

- **18 rooms across 5 room types:** Jasmine Classic (5), Nile View Deluxe (5), Courtyard Suite
  (4), Levantine Family Suite (2), Atelier Terrace Suite (2).
- **14 base rate matrix rows** covering every exact guest count `1..max_guests` per room type.
- **One example seasonal rate rule** (“Winter Peak 2026–27” for Nile View Deluxe, 20–21 December
  2026 to 9 January 2027) with its own complete 3-row matrix.
- **One example offer** (“Golden Hour — Suites for Three Nights”, 10% off, minimum 3 nights,
  valid for check-ins 2026-12-01 to 2027-12-31, Courtyard Suite and Atelier Terrace Suite).
- **Settings:** 25% flat deposit, 15-minute holds, auto-confirm online, EGP only, no taxes or
  fees, hotel timezone `Africa/Cairo`; and a non-committal cancellation notice with optional
  deadline/refund fields set to `null`.
- **Two staff accounts** with Better Auth-compatible `credential` accounts and scrypt password
  hashes.

The catalogue source of truth is `src/content/catalog.ts`, shared by the seed script and the
landing-page room preview.

### 3. Staff identity and access

- **Better Auth** (`src/lib/auth.ts`) with the Drizzle MySQL adapter, email + password only,
  `disableSignUp: true` and a 12-hour session.
- **Roles and active flag:** `user.role` (`receptionist | admin`) and `user.active` are Better
  Auth additional fields with `input: false`, so clients can read them from a session but can
  never set them through auth endpoints.
- **Deactivated staff** cannot create a session (`databaseHooks.session.create.before` refuses)
  and any existing session is treated as signed out by `getStaffSession()`.
- **Server-side authorization:** `src/lib/staff-session.ts` exposes `getStaffSession()`,
  `requireStaff()` and `requireAdmin()`. The staff layout, front desk page and admin page call
  these on every request. Unauthenticated requests are redirected to `/staff/login`;
  receptionists requesting `/staff/admin` are redirected to `/staff?forbidden=admin`.
- **Host-based staff entry:** `src/proxy.ts` (Next.js 16’s renamed middleware) rewrites requests
  on `STAFF_HOST` into `/staff/*` while never touching `/api`, Next.js assets or files with
  extensions. The `/staff` path on the main host remains a complete fallback. The proxy only
  routes; it does not perform authorization.
- **Auth endpoints:** `src/app/api/auth/[...all]/route.ts` via `toNextJsHandler(auth)`.
  Session cookies are HTTP-only with the prefix `maison-etoile`.
- **Guests have no accounts.** Guest lookup (high-entropy reference + email) is a Day 2+ feature;
  nothing guest-facing writes to the auth tables today.

### 4. Design system

Tokens live in `src/app/globals.css` (`@theme`):

| Token | Value | Use |
| --- | --- | --- |
| `paper` | `#F3EBDD` | Page background |
| `paper-deep` | `#E7DBC7` | Alternate bands and cards |
| `ink` | `#1F2A2A` | Primary text |
| `deep-sea` | `#163F43` | Primary surfaces, buttons, staff panel |
| `terracotta` | `#A64A33` | Editorial accents, focus rings, script words |
| `sage` | `#74816E` | Quiet accents and status badges |
| `brass` | `#A9854F` | Hairlines, ornaments, metallic accents |

Typography is loaded through `next/font/google` in `src/app/layout.tsx` and exposed as theme
fonts:

- **Fraunces** (`font-display`) — display headlines and numbers (~70% serif-led editorial voice
  together with Newsreader).
- **Newsreader** (`font-serif`) — long-form body copy and pull quotes, default body face.
- **Pinyon Script** (`font-script`, `.script-accent`) — restrained decorative accent words only
  (~30% accent layer, never body copy or UI labels).
- **DM Sans** (`font-sans`) — functional labels, buttons, forms, badges and future staff data.

Reusable primitives: `Button` (`primary`, `secondary`, `terracotta`, `ghost`, `onDark`),
`Badge`, `Input`, `Wordmark`/`StarMark`, and SVG illustration plates (`RoomMotif`, one per room
type). The pages are the Day 1 design showcase:

- `/` — editorial landing page: hero and arch illustration, house story, five-room preview with
  base EGP rates, a Day 1 project ledger documenting typography and palette tokens, and footer.
  No booking controls are presented as working.
- `/staff/login` — split editorial sign-in with accessible labels, a generic error alert and
  development-only demo account fillers.
- `/staff` and `/staff/admin` — authenticated staff shell and role-guarded placeholders that
  clearly label planned functionality as not yet built.

Next.js Cache Components (`cacheComponents` / `partialPrefetching`) is intentionally disabled in
`next.config.ts` for now because every staff route reads the session cookie per request.

---

## Project structure

```text
drizzle/                        Generated SQL migrations and Drizzle meta
scripts/seed.ts                 Idempotent demo seed
src/
  app/
    api/auth/[...all]/route.ts  Better Auth route handler
    staff/login/                Sign-in screen (client form + server guard)
    staff/(protected)/          Protected layout, front desk, admin preview
    globals.css                 Design tokens, base styles, utilities
    layout.tsx                  Fonts, metadata, root layout
    page.tsx                    Day 1 editorial landing page
  components/
    brand-mark.tsx              Star mark and wordmark
    room-motif.tsx              Abstract SVG room illustrations
    staff/sign-out-button.tsx
    ui/                         Button, Input, Badge
  content/catalog.ts            Seed + landing catalogue source of truth
  db/
    index.ts                    MySQL pool (TLS, UTC session) + Drizzle client
    schema/                     auth, catalog, inventory, pricing, booking, governance
  lib/                          env, auth, auth-client, staff-session, roles, money, utils
  modules/settings/             Booking and cancellation policy schemas + defaults
  proxy.ts                      Host-based staff rewrite
tests/                          Vitest unit suite (22 tests)
```

---

## Verification (Day 1)

Verified locally against MySQL 8.4.13 and Node.js 24.20.0:

- `npm run typecheck` — passed.
- `npm run lint` — passed with no warnings.
- `npm test` — 5 files, 22 tests passed (catalogue integrity, money formatting, booking/policy
  defaults, role rules, Drizzle table invariants).
- `npx drizzle-kit generate --name init` — produced `drizzle/0000_init.sql` for all 20 tables,
  29 foreign keys, 25 CHECK constraints and supporting indexes.
- `npx drizzle-kit migrate` — applied cleanly to a fresh database; migration recorded in
  `__drizzle_migrations`.
- `npm run db:seed` — ran twice: first run created 2 staff and all catalogue rows; second run
  updated in place (0 duplicates; 18 rooms, 14 base rates, 3 rate-rule rates, 2 offer links,
  2 settings).
- Database constraint checks — 17 targeted inserts inside a rolled-back transaction confirmed:
  duplicate room-night rejected by the primary key, single-owner occupancy CHECK, reservation
  date and total equations, cancellation review lifecycle (including blank staff reasons and
  refund requirements), unique payment keys, positive amounts and enum validation.
- `npm run build` — production build succeeded; `/` is static, staff pages and auth API are
  dynamic, and the proxy is compiled.
- Live HTTP smoke test on the production server:
  - guest home `/` → 200; `/staff` unauthenticated → 307 to `/staff/login`;
  - `/staff/login` → 200; `staff.localhost` `/` → 307 to `/staff/login`, `/login` → 200;
  - sign-up endpoint → 400 (public registration disabled); untrusted origin sign-in → 403;
  - seeded admin sign-in → 200 + HTTP-only `maison-etoile.session_token`; `/staff` and
    `/staff/admin` → 200;
  - seeded receptionist sign-in → `/staff` 200, `/staff/admin` → 307 to
    `/staff?forbidden=admin`;
  - deactivated receptionist → existing session redirected to sign-in and new sign-in → 401;
    reactivation restores access;
  - sign-out → 200, after which `/staff` → 307 again.

---

## Explicitly out of scope for Day 1

The following are **not implemented** in this build and must not be treated as working:

- Day 2 booking kernel: availability search, pricing resolution, holds, deposit checkout,
  payment simulation, reservation creation/confirmation, reference generation.
- Guest lookup and the signed guest cookie; guest cancellation request submission.
- Staff operational screens: reservation search, phone bookings, check-in/check-out,
  modifications, room rack, room blocks, rate and offer editors.
- Cancellation review workflow and refund recording UI.
- Revenue report and admin activity log UI.
- Real payment gateways, outbound email/SMS/WhatsApp, media uploads, guest accounts, taxes/fees.
- A database-backed admin policy editor: the cancellation policy notice/rule fields exist in
  `settings` with non-committal defaults, but no editing UI is included.

The `/staff`, `/staff/admin`, and landing-page sections describe these upcoming capabilities as
placeholders only.
