import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StarMark } from "@/components/brand-mark";
import { PriceBreakdown } from "@/components/storefront/price-breakdown";
import { RoomGallery } from "@/components/storefront/room-gallery";
import { SiteShell } from "@/components/storefront/site-shell";
import { StayPolicy } from "@/components/storefront/stay-policy";
import { StaySearchForm } from "@/components/storefront/stay-search-form";
import { StaySummary } from "@/components/storefront/stay-summary";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { formatEgpFromMinor } from "@/lib/money";
import {
  searchAvailability,
  type AvailabilitySearchResult,
} from "@/modules/booking/availability";
import { hotelDateString } from "@/modules/booking/dates";
import { BookingValidationError } from "@/modules/booking/errors";
import { getStorefrontRoomTypeBySlug } from "@/modules/storefront/catalog";
import { formatPercent } from "@/modules/storefront/format";
import {
  parseStayQuery,
  roomBookingHref,
  roomDetailHref,
  stayFormDefaults,
  type RawSearchParams,
  type StayQuery,
} from "@/modules/storefront/search";
import { resolveRoomStayState } from "@/modules/storefront/stay-state";
import { getBookingSettings, getCancellationPolicy } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

type RoomDetailProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<RawSearchParams>;
};

// Deduplicate the catalogue read between `generateMetadata` and the page.
const getRoomType = cache(getStorefrontRoomTypeBySlug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const roomType = await getRoomType(slug);

  if (!roomType) {
    return {
      title: "Room not found",
      description: "This room type is not part of the Maison Étoile collection.",
    };
  }

  const description =
    roomType.description.length > 155
      ? `${roomType.description.slice(0, 152)}…`
      : roomType.description;

  return {
    title: roomType.name,
    description,
  };
}

export default async function RoomDetailPage({ params, searchParams }: RoomDetailProps) {
  const [{ slug }, raw] = await Promise.all([params, searchParams]);
  const roomType = await getRoomType(slug);

  if (!roomType) {
    notFound();
  }

  const parsed = parseStayQuery(raw);
  const defaults = stayFormDefaults(raw);

  const [settings, policy] = await Promise.all([
    getBookingSettings(db),
    getCancellationPolicy(db),
  ]);

  const today = hotelDateString(new Date(), settings.hotelTimezone);

  let query: StayQuery | null = null;
  let availability: AvailabilitySearchResult | null = null;
  let searchError: string | null = null;

  if (parsed.status === "valid") {
    try {
      availability = await searchAvailability(parsed.query);
      query = parsed.query;
    } catch (error) {
      if (error instanceof BookingValidationError) {
        searchError = error.message;
      } else {
        throw error;
      }
    }
  } else if (parsed.status === "invalid") {
    searchError = parsed.message;
  }

  const activeQuery = query && availability && !searchError ? query : null;
  const stayState =
    activeQuery && availability
      ? resolveRoomStayState(roomType, activeQuery, availability)
      : null;

  const startingPrice =
    roomType.lowestNightlyRateMinor !== null
      ? formatEgpFromMinor(roomType.lowestNightlyRateMinor)
      : null;

  const formKey = `${defaults.checkIn}|${defaults.checkOut}|${defaults.guests}`;
  const searchAction = `/rooms/${encodeURIComponent(roomType.slug)}`;

  return (
    <SiteShell>
      <article>
        <div className="mx-auto max-w-7xl px-6 pt-10 lg:px-10 lg:pt-14">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/70">
              <li>
                <Link href="/" className="transition-colors hover:text-terracotta">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/rooms" className="transition-colors hover:text-terracotta">
                  Rooms &amp; suites
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-ink/70">
                {roomType.name}
              </li>
            </ol>
          </nav>
        </div>

        <header className="mx-auto max-w-7xl px-6 pb-10 pt-8 lg:px-10 lg:pb-12">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <p className="eyebrow text-terracotta">
                {roomType.tagline ?? "Maison Étoile"}
              </p>
              <h1 className="mt-5 font-display text-[clamp(2.8rem,5.6vw,4.8rem)] leading-[0.98] font-[340] tracking-[-0.035em]">
                {roomType.name}
              </h1>
              <p className="mt-6 max-w-2xl font-serif text-[1.1rem] leading-[1.78] text-ink/75">
                {roomType.description}
              </p>
            </div>

            <div className="lg:col-span-4 lg:pb-1">
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <Badge tone="sage">Up to {roomType.maxGuests} guests</Badge>
                <Badge tone="sea">
                  {roomType.roomCount} {roomType.roomCount === 1 ? "room" : "rooms"}
                </Badge>
                {roomType.roomLabels.length > 0 ? (
                  <Badge tone="brass">Rooms {roomType.roomLabels.join(" · ")}</Badge>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-10 lg:pb-28">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <RoomGallery
                name={roomType.name}
                motif={roomType.motif}
                photos={roomType.photos}
              />

              <section
                aria-labelledby="amenities-heading"
                className="mt-12 border-t border-ink/10 pt-8"
              >
                <p className="eyebrow text-terracotta">In the room</p>
                <h2
                  id="amenities-heading"
                  className="mt-3 font-display text-[clamp(1.9rem,3vw,2.5rem)] leading-[1.04] font-[340] tracking-[-0.025em]"
                >
                  What comes with it.
                </h2>

                <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  {roomType.amenities.map((amenity) => (
                    <li
                      key={amenity}
                      className="flex items-start gap-3 border-b border-ink/10 pb-3 font-serif text-[1rem] leading-[1.6] text-ink/75"
                    >
                      <StarMark className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
                      <span>{amenity}</span>
                    </li>
                  ))}
                </ul>

                {roomType.roomLabels.length > 0 ? (
                  <p className="mt-5 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                    This room type includes rooms {roomType.roomLabels.join(", ")}. The exact
                    room is assigned when a reservation is confirmed.
                  </p>
                ) : null}
              </section>
            </div>

            <aside className="lg:col-span-5">
              <div className="space-y-5 lg:sticky lg:top-28">
                <div className="rounded-t-[4rem] rounded-b-2xl border border-brass/30 bg-paper-deep/55 p-5 shadow-[0_24px_60px_-46px_rgba(31,42,42,0.5)] sm:p-6">
                  <p className="eyebrow text-terracotta">Your stay</p>
                  <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
                    Check these dates.
                  </h2>
                  <div className="mt-5">
                    <StaySearchForm
                      key={formKey}
                      action={searchAction}
                      defaults={defaults}
                      minCheckIn={today}
                      maxGuests={roomType.maxGuests}
                      layout="compact"
                    />
                  </div>
                </div>

                <section
                  aria-label="Price and availability"
                  className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6"
                >
                  {searchError ? (
                    <>
                      <div
                        role="alert"
                        className="border-l-2 border-terracotta bg-terracotta/10 px-4 py-3 font-sans text-[0.8125rem] leading-relaxed text-terracotta"
                      >
                        <p className="font-medium">{searchError}</p>
                        <p className="mt-1 text-terracotta/80">
                          Adjust the dates or guest count above to try again.
                        </p>
                      </div>

                      <div className="mt-5">
                        <p className="font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/70">
                          Starting rate
                        </p>
                        <p className="mt-2 font-display text-[2rem] leading-none font-[380] text-deep-sea">
                          {startingPrice ?? "Rate on request"}
                          {startingPrice ? (
                            <span className="ml-2 font-sans text-[0.625rem] font-medium uppercase tracking-[0.14em] text-ink/70">
                              / night
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-3 font-serif text-[0.98rem] leading-[1.68] text-ink/75">
                          The lowest base nightly rate in EGP for this room type. Choose dates
                          to see the exact rate for your stay.
                        </p>
                      </div>
                    </>
                  ) : stayState?.kind === "available" && activeQuery && availability ? (
                    <>
                      <StaySummary query={activeQuery} nightCount={availability.nightCount} />

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-[1.55rem] leading-none font-[350] tracking-[-0.02em]">
                          Your stay
                        </h3>
                        <Badge tone="sage">
                          {stayState.availableRoomCount}{" "}
                          {stayState.availableRoomCount === 1 ? "room" : "rooms"} free
                        </Badge>
                      </div>

                      <PriceBreakdown quote={stayState.quote} className="mt-5" />

                      <div className="mt-5 border-t border-ink/10 pt-4">
                        <Link
                          href={roomBookingHref(roomType.slug, activeQuery)}
                          className={buttonVariants({ variant: "primary", size: "lg" })}
                        >
                          Reserve these dates
                        </Link>
                        <p className="mt-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                          Continuing creates a {settings.holdMinutes}-minute hold with the
                          price above, then takes you to demo checkout. No payment is taken
                          yet and no real card is charged.
                        </p>
                      </div>
                    </>
                  ) : stayState?.kind === "unavailable" ? (
                    <>
                      <p className="eyebrow text-terracotta">Availability</p>
                      <h3 className="mt-3 font-display text-[1.55rem] leading-tight font-[350] tracking-[-0.02em]">
                        No rooms free for these dates.
                      </h3>
                      <p className="mt-3 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                        Every room of this type is already taken for at least one night of your
                        stay. Try different dates, a shorter stay or another room type.
                      </p>
                      <Link
                        href={roomDetailHref(roomType.slug)}
                        className={`${buttonVariants({ variant: "secondary", size: "sm" })} mt-5`}
                      >
                        See starting rate
                      </Link>
                    </>
                  ) : stayState?.kind === "over-capacity" && activeQuery ? (
                    <>
                      <p className="eyebrow text-terracotta">Capacity</p>
                      <h3 className="mt-3 font-display text-[1.55rem] leading-tight font-[350] tracking-[-0.02em]">
                        This room sleeps up to {stayState.maxGuests} guests.
                      </h3>
                      <p className="mt-3 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                        Your party of {activeQuery.guestCount} is larger than the{" "}
                        {roomType.name} can accommodate. Choose a larger room type, or search
                        for fewer guests.
                      </p>
                      <Link
                        href={roomDetailHref(roomType.slug, {
                          ...activeQuery,
                          guestCount: roomType.maxGuests,
                        })}
                        className={`${buttonVariants({ variant: "secondary", size: "sm" })} mt-5`}
                      >
                        Search for up to {roomType.maxGuests} guests
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="eyebrow text-terracotta">Rates</p>
                      <p className="mt-3 font-display text-[2.2rem] leading-none font-[380] tracking-[-0.02em] text-deep-sea">
                        {startingPrice ?? "Rate on request"}
                        {startingPrice ? (
                          <span className="ml-2 font-sans text-[0.625rem] font-medium uppercase tracking-[0.14em] text-ink/70">
                            / night
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-3 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                        Starting rate in EGP for the lowest guest count. Choose dates above to
                        see live availability, any seasonal override and the exact total.
                      </p>
                      <ul className="mt-4 space-y-2 border-t border-ink/10 pt-4 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                        <li>{formatPercent(settings.depositRatePercent)} deposit on the total</li>
                        <li>{settings.holdMinutes}-minute hold while paying</li>
                        <li>
                          {settings.taxesAndFeesEnabled
                            ? `Taxes and fees: ${formatEgpFromMinor(settings.feesMinor)}`
                            : "No taxes or fees configured"}
                        </li>
                        <li>Demo payments only — no real card is charged</li>
                      </ul>
                    </>
                  )}
                </section>
              </div>
            </aside>
          </div>

          <div className="mt-20 border-t border-ink/10 pt-14">
            <StayPolicy settings={settings} policy={policy} />
          </div>
        </div>
      </article>
    </SiteShell>
  );
}
