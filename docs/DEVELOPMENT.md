# Development

This guide covers local setup, environment configuration, database workflow, seed
data and common issues. Test-specific setup is in [TESTING.md](TESTING.md).

## Prerequisites

- Node.js 24+ and npm 11+
- MySQL 8.4+ (Railway MySQL or a local MySQL server)
- Docker (optional, for the disposable local test database)
- Microsoft Edge on Windows (only for `npm run e2e:guest-flow`)

## Environment setup

Copy the template and replace every placeholder:

```bash
cp .env.example .env
```

`.env` is gitignored. Never commit credentials, certificates or generated secrets.

Generate a Better Auth secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | MySQL `mysql://` connection URL. Locally use the public endpoint; inside Railway use the private `*.railway.internal` URL. URL-encode special password characters. |
| `DATABASE_SSL_CA` | Public endpoints only | PEM CA certificate for the MySQL service. Newlines may be escaped as `\n`. Required for public endpoints; omit for `*.railway.internal`. |
| `NEXT_PUBLIC_APP_URL` | Yes | Guest-site origin, e.g. `http://localhost:3000` |
| `NEXT_PUBLIC_STAFF_URL` | Yes | Staff-site origin, e.g. `http://staff.localhost:3000` |
| `STAFF_HOST` | Yes | Host rewritten to `/staff/*` by `src/proxy.ts`, e.g. `staff.localhost` |
| `BETTER_AUTH_URL` | Yes | Better Auth base URL (same origin as the auth API) |
| `BETTER_AUTH_SECRET` | Yes | Random secret of at least 32 characters; also derives guest-access signing keys |
| `BETTER_AUTH_TRUSTED_ORIGINS` | No | Comma-separated extra browser origins allowed to call auth endpoints |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Seed only | Administrator account created by `npm run db:seed` |
| `SEED_RECEPTION_NAME`, `SEED_RECEPTION_EMAIL`, `SEED_RECEPTION_PASSWORD` | Seed only | Receptionist account created by `npm run db:seed` |
| `SEED_ALLOW_EXISTING` | Optional | Set to `1` only to intentionally update seeded demo rows in a populated database |
| `TEST_DATABASE_URL`, `TEST_REMOTE_DATABASE_OPT_IN`, `TEST_DATABASE_SSL_CA`, `TEST_SEED_*` | Tests only | Isolated test database configuration in `.env.test`; see [TESTING.md](TESTING.md) |

`.env.test.example` documents the test variables. The test environment is never
loaded as a fallback for application `DATABASE_URL`.

### Database transport

- **Public endpoint from this machine:** use the service's public MySQL URL as
  `DATABASE_URL` and set `DATABASE_SSL_CA` to the service-generated CA certificate.
  Public connections require verified TLS; the app never disables certificate checks.
- **Inside Railway:** use the private `*.railway.internal` URL. It resolves only from
  the same Railway project and travels over Railway's encrypted private network, so
  `DATABASE_SSL_CA` is not required.
- **Local development:** `localhost` / `127.0.0.1` is allowed outside production.
  Production refuses a loopback database host.

## Database workflow

Run these commands from the repository root with `.env` configured:

```bash
npm run db:check       # read-only server, schema, migration, row count and TLS inspection
npm run db:migrate     # apply pending Drizzle migrations
npm run db:seed        # seed an empty, migrated database
npm run db:seed:photos # idempotent room_photos-only upsert
npm run db:studio      # open Drizzle Studio
npm run db:generate    # generate a migration from schema changes
```

Safety behavior:

- `db:check` only reads metadata and counts.
- `db:migrate` never drops, truncates or resets data. It refuses to touch a
  non-empty database that Drizzle does not manage.
- `db:seed` inspects the target first and refuses if any known table already has
  rows unless `SEED_ALLOW_EXISTING=1` is set. That opt-in updates demo rows in place
  on natural keys (including staff passwords) and still drops nothing.
- `db:seed:photos` only upserts `room_photos` for existing seeded room types and is
  safe to rerun.

### Seed data

Seeding an empty database creates:

- Two staff accounts (administrator and receptionist) from the `SEED_*` values, with
  Better Auth credential accounts and scrypt password hashes.
- Five room types and 18 physical rooms (Jasmine Classic 5, Nile View Deluxe 5,
  Courtyard Suite 4, Levantine Family Suite 2, Atelier Terrace Suite 2).
- 14 base-rate matrix rows covering every guest count `1..maxGuests` per room type.
- One example seasonal rate rule (“Winter Peak 2026–27” for Nile View Deluxe) with a
  complete 3-row matrix.
- One example offer (“Golden Hour — Suites for Three Nights”, 10% off, minimum 3
  nights, linked to Courtyard Suite and Atelier Terrace Suite).
- Booking settings (25% deposit, 15-minute hold, auto-confirm online, EGP only, no
  taxes/fees, `Africa/Cairo`) and the default non-committal cancellation policy.
- The 19 curated room photos across the five room types.

Set `SEED_ADMIN_PASSWORD` and `SEED_RECEPTION_PASSWORD` to local-only values before
seeding. In development, `/staff/login` shows demo account buttons that fill the form
from the same `SEED_*` name/email/password variables; they are omitted in production
builds. If seed variables are omitted, `scripts/seed.ts` uses its built-in local demo
defaults — override them rather than relying on defaults. Never reuse demo credentials
outside local development.

The catalogue source of truth is `src/content/catalog.ts`; photo definitions live in
`src/content/room-photos.ts`.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run test:unit` | Unit Vitest suite; no database connection |
| `npm run test:integration` | Guarded MySQL integration suite; requires `.env.test` |
| `npm test` | Run unit tests, then guarded integration tests |
| `npm run test:db:up` | Start disposable Docker MySQL test container on `127.0.0.1:3307` |
| `npm run test:db:down` | Destroy the disposable test container and volume |
| `npm run test:db:check` | Validate `TEST_DATABASE_URL` without connecting |
| `npm run test:db:migrate` | Apply migrations to the guarded test database |
| `npm run test:db:seed` | Seed the guarded test database with test-only staff credentials |
| `npm run test:db:seed:photos` | Upsert room photos in the guarded test database |
| `npm run test:db:verify` | Read-only live identity/TLS check and row counts for the test database |
| `npm run e2e:guest-flow` | Run the guarded guest booking E2E flow with a private local server |
| `npm run db:check` | Read-only inspection of `DATABASE_URL` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run db:seed` | Seed `DATABASE_URL` |
| `npm run db:seed:photos` | Upsert only room photos in `DATABASE_URL` |
| `npm run db:studio` | Open Drizzle Studio |
| `npm run db:generate` | Generate a Drizzle migration from schema changes |

### Local URLs

| Surface | URL |
| --- | --- |
| Guest home, rooms and room detail | `http://localhost:3000`, `/rooms`, `/rooms/[slug]` |
| Booking lookup | `http://localhost:3000/lookup` |
| Staff sign-in | `http://localhost:3000/staff/login` |
| Staff front desk and admin | `http://localhost:3000/staff`, `/staff/admin` |
| Staff subdomain | `http://staff.localhost:3000` |

## Common issues

- **`Invalid environment configuration`:** one or more required variables are
  missing or malformed. Check `DATABASE_URL` starts with `mysql://`, URLs are valid,
  and `BETTER_AUTH_SECRET` is at least 32 characters.
- **`ENOTFOUND` for a `*.railway.internal` host:** private hostnames only resolve
  inside the same Railway project. From a workstation, use the public MySQL URL and
  its CA certificate.
- **TLS verification failures (`certificate signature failure`,
  `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE`):** `DATABASE_SSL_CA`
  is missing, stale or from a different service. Copy the current service CA into
  `DATABASE_SSL_CA` (escape newlines as `\n`). Certificate verification cannot be
  disabled.
- **Seed refuses to run:** the database already contains rows. Use the existing data,
  or set `SEED_ALLOW_EXISTING=1` only when you intentionally want to update demo rows
  in place.
- **Integration tests refuse to start:** `TEST_DATABASE_URL` is missing or fails the
  safety guard. Follow [TESTING.md](TESTING.md); tests never fall back to
  `DATABASE_URL`.
- **E2E cannot launch a browser:** `e2e:guest-flow` requires Microsoft Edge installed
  at the path configured in `scripts/e2e-guest-flow.ts` and a free local CDP port.
