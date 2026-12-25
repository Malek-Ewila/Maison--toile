# Maison Étoile

Maison Étoile is a full-stack booking and hotel-operations demo for a fictional
eighteen-room boutique house in Garden City, Cairo. It covers the guest journey
from live availability and date-specific pricing through a time-limited hold,
private booking access, demo checkout and cancellation requests — plus a staff
workspace for front-desk operations and hotel administration.

> **Demo project:** payments are simulated. No real card details are collected or
> charged, and no refunds are processed. Room photographs are representative stock
> imagery, not photographs of a real property.

## What you can do

**Guests**

- Search live availability and exact nightly pricing by stay dates and guest count.
- Browse five room types, photo galleries, policies and an itemised price breakdown.
- Create a time-limited hold, view it behind a signed private-access cookie, and
  return later with the reservation reference plus matching guest email.
- Run a demo deposit checkout with success, decline, pending and error outcomes.
- Submit a cancellation request without cancelling the stay — only staff can review it.

**Staff**

- **Receptionists:** today's arrivals/departures, 18-room calendar rack, reservation
  search and detail, phone bookings, stay modifications with repricing,
  check-in/check-out, cancellation review and direct cancellation.
- **Administrators:** room types and physical rooms, base-rate and date-range rate
  matrices, single-best offers, room blocks, stay-date revenue/occupancy reports and
  the attributed activity log.

## Technology stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind CSS v4, custom editorial design tokens, local Google fonts |
| Database | MySQL 8.4+ (Railway MySQL supported), Drizzle ORM and migrations |
| Auth | Better Auth email/password for staff; signed HMAC cookie for guest access |
| Validation | Zod |
| Testing | Vitest (unit + MySQL integration), guarded E2E script using headless Edge |
| Tooling | tsx, ESLint, Drizzle Kit |

## Architecture at a glance

The application is a Next.js server-rendered app backed by MySQL. Server components
and server actions call typed domain modules under `src/modules/`, which own pricing,
booking integrity, payments and staff authorization. Drizzle defines 20 application
tables and Drizzle migrations manage the schema.

Room nights are owned by `room_occupancy` with a `(room_id, stay_date)` primary key,
so two stays or a room block can never own the same night. Reservation price and
per-night totals are immutable snapshots, and all money is stored as integer
piastres. Staff routes are protected by server-side Better Auth session checks;
guest booking pages require a signed capability cookie tied to one reservation.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for modules, routes, data model and
implementation decisions.

## Quick start

**Prerequisites:** Node.js 24+, npm 11+, and a MySQL 8.4+ database. Railway MySQL is
supported; local MySQL or the disposable Docker test database are alternatives for
testing.

```bash
# 1. Install dependencies
npm install

# 2. Create local configuration (never commit .env)
cp .env.example .env

# 3. Set DATABASE_URL (and DATABASE_SSL_CA for public endpoints), the site/auth
#    origins and BETTER_AUTH_SECRET. Generate a secret with:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 4. Set SEED_ADMIN_PASSWORD and SEED_RECEPTION_PASSWORD (10+ characters) for the
#    demo staff accounts. Use local-only values you do not reuse elsewhere.

# 5. Inspect the target read-only, apply migrations, then seed an empty database
npm run db:check
npm run db:migrate
npm run db:seed

# 6. Start the development server
npm run dev
```

- `db:check` is read-only. `db:migrate` never drops or resets data. `db:seed` refuses
  to run when known tables already contain rows unless `SEED_ALLOW_EXISTING=1` is set
  intentionally.
- In development, `/staff/login` shows demo account buttons that fill the form from
  the configured `SEED_*` values. These buttons are omitted in production builds.
- Set `DATABASE_URL` to the private Railway MySQL URL and omit `DATABASE_SSL_CA` only
  for connections inside Railway's private network. Public endpoints require verified
  TLS with the service CA.

| Local surface | URL |
| --- | --- |
| Guest storefront | `http://localhost:3000` |
| Rooms and room detail | `http://localhost:3000/rooms` |
| Booking lookup | `http://localhost:3000/lookup` |
| Staff sign-in | `http://localhost:3000/staff/login` |
| Staff front desk / admin | `http://localhost:3000/staff` · `/staff/admin` |
| Staff subdomain | `http://staff.localhost:3000` (rewritten to `/staff/*`) |

Full setup, environment reference and troubleshooting live in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Demo limitations

- Checkout uses a deterministic demo payment adapter. No payment gateway, card
  storage or real charge exists.
- Cancellation requests never cancel a stay directly. Staff approval releases room
  occupancy and records a refund decision as `recorded_not_processed`; payment rows
  are unchanged.
- Guests have no accounts, passwords or OTP. Access uses reference + matching email
  and a signed cookie for one reservation.
- There is no admin UI for cancellation-policy editing, staff account management,
  uploads, taxes/fees configuration or automated messaging.

See [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) for rules, deferred scope and
photo credits.

## Testing and isolated database

Integration tests and guest E2E create and delete rows. They must use a dedicated
disposable test database configured only in `.env.test`, never the application
`DATABASE_URL`. The safety guard requires `TEST_DATABASE_URL`, rejects production
identity overlap and verifies the live connection identity before writes.

See [docs/TESTING.md](docs/TESTING.md) for test setup, guard rules and exact commands.

## Documentation

| Document | Contents |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Modules, routes, data model, auth, booking lifecycle, pricing, payments and TLS transport |
| [Development](docs/DEVELOPMENT.md) | Local setup, environment variables, database workflow, seed data, scripts and common issues |
| [Testing](docs/TESTING.md) | Unit, integration and E2E suites, test database guard, setup and execution order |
| [Deployment](docs/DEPLOYMENT.md) | Runtime configuration, migrations, smoke checks, operational warnings and troubleshooting |
| [Implementation](docs/IMPLEMENTATION.md) | Business rules, demo data, deferred features, limitations and photo credits |
