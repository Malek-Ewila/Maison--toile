# Implementation Notes

This document preserves Maison Étoile's business rules, demo data decisions, deferred
features and known limitations for future maintainers. Architecture details are in
[ARCHITECTURE.md](ARCHITECTURE.md); setup and tests are in
[DEVELOPMENT.md](DEVELOPMENT.md) and [TESTING.md](TESTING.md).

## Business rules and constraints

### Booking and pricing

- Online bookings start as `pending_payment` holds for the configured hold duration
  (seeded default: 15 minutes). Expired holds release their occupancy lazily and are
  idempotent.
- Online bookings auto-confirm only after a settled successful demo deposit made
  before expiry while the hold is still `pending_payment` and still owns every
  booked room-night. Phone bookings are created directly as `confirmed`, with no
  hold deadline and no payment rows.
- Prices use the exact guest-count base matrix, date-range rule matrices on half-open
  ranges `[start, end)`, and at most one single-best eligible percentage offer.
  Offers never stack. Rounding is half-up to whole piastres and never exceeds the
  base amount.
- Each reservation stores immutable price/night snapshots, applied rule/offer names,
  the deposit rate and cancellation-policy text. Admin changes to current rates or
  offers never rewrite existing reservations.
- Taxes and fees are disabled by default (`taxesAndFeesEnabled: false`,
  `feesMinor: 0`); when enabled, fees are added by the pricing kernel.
- Money is EGP in integer minor units (piastres). Stay dates are calendar strings;
  hotel-local dates and displayed times use the booked timezone setting
  (`Africa/Cairo`).

### Room integrity and staff changes

- `room_occupancy` `(room_id, stay_date)` ownership is the no-double-booking
  boundary for online holds, phone bookings, modifications and admin room blocks.
- Reservation modification is allowed only for `pending_payment`/`confirmed` stays
  before check-in. Re-pricing, night replacement and occupancy replacement happen in
  one transaction; any conflict rolls everything back and payments are preserved.
- Check-in requires `confirmed` ownership of all nights; check-out requires
  `checked_in`. Cancellation approval/cancellation releases occupancy.
- Room blocks own occupancy without creating reservations or touching payment rows.
  Releasing a block removes only block-owned nights.
- Admin guardrails prevent lowering a room type's `maxGuests` below the guest count
  of an active reservation, block room-type changes for rooms with reservation or
  occupancy history, enforce unique slugs/labels, and serialize rule/block conflicts.
- Deleting or deactivating catalogue/offer/rule records leaves existing reservation
  and night snapshots intact.

### Cancellations and refunds

- Guest cancellation requests require a reason and never cancel the reservation,
  release occupancy or alter payments directly.
- Staff review requires an active staff actor, a staff reason and a refund decision
  (`none`, `partial`, `full`). Approval cancels the reservation and releases
  occupancy; decline leaves the stay and occupancy intact.
- Direct staff cancellation is refused while a submitted guest request exists.
- Every approved cancellation records `refund_status = recorded_not_processed`.
  Refunds are never processed automatically and payment rows are never changed.

### Reporting and audit

- Stay-date reports count booked room-nights and net room revenue only for
  `confirmed`, `checked_in` and `checked_out` reservations, sourced from
  `reservation_nights` snapshots. Pending holds, expiries, cancellations and blocks
  are excluded from booked revenue; blocks are reported separately.
- Occupancy uses active rooms in active room types × nights. Report ranges require
  valid dates and are capped at 366 nights.
- Reservation, payment, cancellation and admin mutations write attributed audit rows
  in the same transaction. Activity search filters by action/text and lists newest
  entries first.

### Guest access and privacy

- Guests have no accounts. Access to `/booking/[reference]` and confirmation requires
  a signed, HTTP-only `me_guest_access` cookie scoped to that reservation.
- Lookup requires both a valid reference and the matching guest email. Failures are
  generic and reveal no reservation data; without a valid cookie the booking page
  shows a gate without any details.
- Guest-access token payloads contain only reservation id, reference and timestamps —
  no guest PII — and are invalidated if `BETTER_AUTH_SECRET` rotates.

## Demo data and credentials

- Catalogue source of truth: `src/content/catalog.ts`. It seeds 18 rooms across five
  room types, complete guest-count base matrices (14 rows), one seasonal rate rule
  (3 rows) and one offer linked to two suites.
- Booking/cancellation settings are seeded from `src/modules/settings/booking-policy.ts`
  defaults and snapshotted where required.
- Staff accounts are configured with `SEED_ADMIN_*` and `SEED_RECEPTION_*`
  environment values, with passwords at least 10 characters. `.env.example` contains
  placeholders only; set unique local-only values before seeding. The development
  sign-in page has autofill buttons fed by the same environment values and omits them
  in production builds.
- Never commit real credentials, `.env`, `.env.test`, generated secrets or
  certificates. `.env.test.example` and `.env.example` contain placeholders only.
- Seeded local credentials and the built-in seed fallbacks are for local
  demonstration only; do not reuse them in a deployment.

## Room photography credits

The storefront uses 19 curated, locally served photographs under
`public/images/rooms/<slug>/` (1400×1050 JPEG, 4:3). The existing `room_photos` table
stores site-relative URLs and deterministic ids (`photo-<slug>-NN`), so rerunning the
photo seed updates the same rows without duplicates. `RoomPhoto` falls back to a
room's original SVG `RoomMotif` illustration if an image fails to load or no rows
exist.

All photographs are representative stock imagery for this fictional property,
downloaded from Unsplash or Pexels and cropped/resized. Unsplash images are used under
the [Unsplash License](https://unsplash.com/license) and Pexels images under the
[Pexels License](https://www.pexels.com/license/); both permit free use without
required attribution.

| Room type | Local file | Platform | Source |
| --- | --- | --- | --- |
| Jasmine Classic | `01-garden-bedroom.jpg` | Unsplash | https://images.unsplash.com/photo-1611892440504-42a792e24d32 |
| Jasmine Classic | `02-garden-linen-bed.jpg` | Unsplash | https://images.unsplash.com/photo-1582719478250-c89cae4dc85b |
| Jasmine Classic | `03-rainfall-shower.jpg` | Unsplash | https://unsplash.com/photos/modern-bathroom-with-marble-shower-and-wooden-ceiling-I7O6HwlpW1w |
| Nile View Deluxe | `01-corner-sitting-room.jpg` | Unsplash | https://unsplash.com/photos/luxurious-hotel-room-with-balcony-overlooking-trees-IZ8akRW_5BY |
| Nile View Deluxe | `02-juliet-balcony.jpg` | Unsplash | https://unsplash.com/photos/a-balcony-with-a-table-and-chairs-overlooking-a-body-of-water-jnqzhr_5mF0 |
| Nile View Deluxe | `03-soaking-tub.jpg` | Unsplash | https://unsplash.com/photos/a-bathroom-with-a-tub-sink-and-large-window-N03PjHWOEFA |
| Courtyard Suite | `01-sitting-room.jpg` | Pexels | https://www.pexels.com/photo/1001965/ |
| Courtyard Suite | `02-arcaded-courtyard.jpg` | Pexels | https://www.pexels.com/photo/a-courtyard-with-a-pool-and-plants-27945047/ |
| Courtyard Suite | `03-walk-in-shower.jpg` | Unsplash | https://unsplash.com/photos/a-bathroom-with-a-marble-bathtub-and-a-walk-in-shower-tvtmoa6_rJE |
| Levantine Family Suite | `01-chamber-garden-view.jpg` | Unsplash | https://unsplash.com/photos/a-bed-room-with-two-beds-and-a-table-60S1280_2i8 |
| Levantine Family Suite | `02-second-chamber.jpg` | Unsplash | https://unsplash.com/photos/a-hotel-room-with-two-comfortable-twin-beds-u_nhLLPdUF0 |
| Levantine Family Suite | `03-dining-nook.jpg` | Unsplash | https://unsplash.com/photos/cozy-dining-nook-with-woven-chairs-and-decorative-shelves-S954aHLhiiQ |
| Levantine Family Suite | `04-patterned-tiles.jpg` | Pexels | https://www.pexels.com/photo/moroccan-mosaic-tile-floor-in-sunlight-34296099/ |
| Levantine Family Suite | `05-marble-bathroom.jpg` | Unsplash | https://unsplash.com/photos/a-bathroom-with-a-large-marble-bathtub-next-to-a-walk-in-shower-zBX1enOFfig |
| Atelier Terrace Suite | `01-rooftop-terrace.jpg` | Pexels | https://www.pexels.com/photo/terrace-with-fireplace-in-city-9584741/ |
| Atelier Terrace Suite | `02-planted-lounge.jpg` | Pexels | https://www.pexels.com/photo/aerial-view-of-cozy-outdoor-courtyard-with-seating-13872651/ |
| Atelier Terrace Suite | `03-studio-workspace.jpg` | Unsplash | https://unsplash.com/photos/artists-studio-with-desk-chair-and-large-window-fybrevHYvWc |
| Atelier Terrace Suite | `04-sunlit-reading-nook.jpg` | Unsplash | https://unsplash.com/photos/sunlight-streams-through-plants-onto-a-chair-Y-95B4hj9Bk |
| Atelier Terrace Suite | `05-outdoor-shower.jpg` | Unsplash | https://unsplash.com/photos/outdoor-shower-with-palm-trees-and-greenery-46ovTttDubE |

## Deferred features and scope boundaries

The following are intentionally **not implemented** and should not be presented as
working:

- Real payment gateway integration, card storage, webhooks or real deposit charges.
  Checkout is demo-only with deterministic outcomes.
- Guest accounts, passwords, OTP or social sign-in.
- Automated refund execution or reconciliation. Cancellations record decisions only.
- Outbound email, SMS or WhatsApp notifications.
- Media uploads or an admin interface for editing room photos.
- Tax/fee configuration UI or multi-currency support (EGP only).
- A database-backed admin editor for booking/cancellation policy settings, staff
  account management or password reset flows.
- Automated backups, monitoring dashboards or deployment infrastructure files.
- Multi-property support, channel integrations or housekeeping modules.

## Known limitations and future considerations

- The schema uses one initial migration; future schema changes should generate new
  Drizzle migrations and account for existing production data.
- The test-database guard hardcodes a single approved remote Railway test service;
  rotating that service requires updating the guard constants and unit tests.
- The remote test service CA must be kept current in `.env.test`; the guard requires
  verified TLS and has no insecure escape hatch.
- The guest E2E script is Windows/Edge-specific (hardcoded Edge path and CDP port)
  and should be made portable before adding a cross-platform CI browser matrix.
- Staff authentication currently relies on environment-derived seed accounts; a
  production rollout should add account administration, password reset and email
  verification workflows.
- Real payment integration should implement the existing `PaymentProvider` interface
  without weakening hold-expiry, occupancy and idempotency settlement rules.
- If `BETTER_AUTH_SECRET` rotates, existing staff sessions and guest access cookies
  become invalid; guests can re-enter through `/lookup`.
