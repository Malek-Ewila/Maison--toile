# Deployment

Maison Étoile runs as a standard Next.js Node server (`npm run build`, then
`npm run start`) backed by an external MySQL database. Railway MySQL is supported for
both private-network and public-TLS connections. No Dockerfile or
infrastructure-as-code file is included in this repository.

## Runtime architecture

- Deploy the Next.js app and the MySQL database in the same private network where
  possible. Use the MySQL service's private `*.railway.internal` URL for runtime
  `DATABASE_URL`.
- If the app connects to MySQL over a public endpoint, require TLS and pin the
  database service's CA certificate in `DATABASE_SSL_CA`.
- Build with production `NEXT_PUBLIC_*` values already set: Next.js embeds these in
  the browser bundle at build time.

## Required runtime environment variables

Do not commit real values. Configure secrets in the hosting provider.

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | MySQL `mysql://` connection URL for the production database |
| `DATABASE_SSL_CA` | Public MySQL endpoint | Current service CA certificate in PEM format (newlines may be escaped as `\n`). Not needed on the private Railway network. |
| `NEXT_PUBLIC_APP_URL` | Yes | Public HTTPS origin of the guest site |
| `NEXT_PUBLIC_STAFF_URL` | Yes | Public HTTPS origin of the staff site |
| `STAFF_HOST` | Yes | Staff hostname rewritten to `/staff/*`, e.g. `staff.your-domain.com` |
| `BETTER_AUTH_URL` | Yes | Public base URL of the auth API origin |
| `BETTER_AUTH_SECRET` | Yes | Random secret of at least 32 characters |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional | Comma-separated extra browser origins permitted to call auth endpoints |

Production also sets `NODE_ENV=production` through the build/runtime workflow. Never
set `TEST_*` variables, `.env.test`, or `SEED_*` credentials in a production runtime
unless you are intentionally provisioning demo data through the seed script. Keep
development/demo seed passwords separate from production credentials.

All origins and `STAFF_HOST` must match the real deployment hostnames. Production
does not add localhost alternates to trusted origins.

## TLS and transport rules

Connection and TLS policy is defined in `src/db/config.ts` and is intentionally
strict:

- Loopback database hosts are refused when `NODE_ENV=production`.
- Public hosts require `DATABASE_SSL_CA`, TLS 1.2+ and certificate verification
  against the pinned CA (`rejectUnauthorized: true`).
- `*.railway.internal` uses Railway's encrypted private network and does not require
  a public CA.
- There is no environment flag or test bypass that disables certificate verification
  in application or production configuration.

If a MySQL service certificate or CA is rotated, update `DATABASE_SSL_CA`
immediately. Certificate verification failures fail closed by design.

## Migrations and seed considerations

Operational scripts read `.env` or environment variables and use the same connection
config as the app:

```bash
npm run db:check    # read-only preflight: server, tables, migrations, counts, TLS
npm run db:migrate  # apply pending Drizzle migrations
```

- Take a database backup before schema changes.
- `db:migrate` never drops, truncates or resets data, and refuses unmanaged non-empty
  databases. It is not run automatically by the app.
- `db:seed` is for an empty database and refuses populated data unless
  `SEED_ALLOW_EXISTING=1` is set. That opt-in updates seeded demo rows in place
  (including staff passwords) without dropping tables. Do not run it against a
  production database unless those demo updates are intentional.
- `db:seed:photos` only upserts curated `room_photos` rows for existing seeded room
  types and is safe to rerun.
- Migrations and seeds for tests must use the guarded test CLI against a dedicated
  test database, never production. See [TESTING.md](TESTING.md).

## Production smoke checks

After deploying, verify:

1. `GET /` and `/rooms` return 200 and render the storefront from the database.
2. `GET /rooms/<seeded-slug>` returns 200 with gallery/pricing; an unknown slug
   returns 404.
3. Anonymous `GET /staff` redirects to `/staff/login`; `/staff/login` returns 200.
4. Production `/staff/login` does not render development demo-account buttons.
5. An active administrator can sign in and load `/staff` and `/staff/admin*`.
6. An active receptionist can load `/staff` but is redirected from `/staff/admin`
   to `/staff?forbidden=admin`.
7. Public sign-up is rejected and sign-in from an untrusted origin fails.
8. Signing out revokes access to `/staff`.
9. Checkout pages clearly state that payment is demo-only; no real card data is
   requested.

Health/status endpoints beyond the auth API are not provided; use the checks above
and your hosting provider's HTTP monitoring.

## Operational warnings

- **No real payments:** the demo provider never charges a card and there is no
  gateway integration.
- **No automated refunds:** approved cancellations record a refund decision with
  `refund_status = recorded_not_processed`; payment rows are unchanged.
- **No outbound messaging:** email/SMS/WhatsApp notifications are not implemented.
- **Guest access:** booking access relies on `BETTER_AUTH_SECRET`; rotating it
  invalidates existing guest access cookies. Guests can regain access through
  `/lookup` with their reference and matching email.
- **Static assets:** room photos are served from `public/images/rooms/`; ensure the
  build includes them.

## Troubleshooting

- **`Invalid environment configuration`:** verify all required variables are set and
  valid (`DATABASE_URL` must start with `mysql://`; auth/site URLs must be valid;
  `BETTER_AUTH_SECRET` must be at least 32 characters).
- **`ENOTFOUND` on a `*.railway.internal` host:** private hostnames only resolve
  inside the same Railway project. Use a public endpoint with TLS from outside, or
  run inside the project's private network.
- **TLS errors (`certificate signature failure`, `SELF_SIGNED_CERT_IN_CHAIN`,
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE`):** the CA is missing or stale, or the endpoint
  belongs to a different service. Replace `DATABASE_SSL_CA` with the current CA for
  that service; never disable verification.
- **Staff sign-in redirects or returns to login:** confirm the account is active,
  `BETTER_AUTH_URL`/`NEXT_PUBLIC_*`/`STAFF_HOST` match the deployed origins, and the
  secret is consistent across instances.
- **Seed refuses to run:** existing rows were detected; this is expected protection.
  Use `SEED_ALLOW_EXISTING=1` only for intentional demo updates.
