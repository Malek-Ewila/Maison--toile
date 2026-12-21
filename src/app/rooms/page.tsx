import type { Metadata } from "next";
import Link from "next/link";
import { StarMark } from "@/components/brand-mark";
import { RoomCard } from "@/components/storefront/room-card";
import { SiteShell } from "@/components/storefront/site-shell";
import { StaySearchForm } from "@/components/storefront/stay-search-form";
import { StaySummary } from "@/components/storefront/stay-summary";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import {
  searchAvailability,
  type AvailabilitySearchResult,
} from "@/modules/booking/availability";
import { hotelDateString } from "@/modules/booking/dates";
import { BookingValidationError } from "@/modules/booking/errors";
import { listStorefrontRoomTypes } from "@/modules/storefront/catalog";
import { formatPercent } from "@/modules/storefront/format";
import {
  parseStayQuery,
  stayFormDefaults,
  type RawSearchParams,
  type StayQuery,
} from "@/modules/storefront/search";
import { resolveRoomStayState, type RoomStayState } from "@/modules/storefront/stay-state";
import { getBookingSettings } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rooms & suites",
  description:
    "Browse the rooms and suites of Maison Étoile in Garden City, Cairo. Live availability, exact EGP nightly rates and capacity for every room type.",
};

export default async function RoomsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const raw = await searchParams;
  const parsed = parseStayQuery(raw);
  const defaults = stayFormDefaults(raw);

  const [roomTypes, settings] = await Promise.all([
    listStorefrontRoomTypes(),
    getBookingSettings(db),
  ]);

  const today = hotelDateString(new Date(), settings.hotelTimezone);
  const maxGuests = Math.max(1, ...roomTypes.map((roomType) => roomType.maxGuests));

  let query: StayQuery | null = null;
  let availability: AvailabilitySearchResult | null = null;
  let searchError: string | null = null;

  if (parsed.status === "valid") {
    query = parsed.query;
    try {
      availability = await searchAvailability(parsed.query);
    } catch (error) {
      if (error instanceof BookingValidationError) {
        searchError = error.message;
        query = null;
        availability = null;
      } else {
        throw error;
      }
    }
  } else if (parsed.status === "invalid") {
    searchError = parsed.message;
  }

  const activeQuery = query && availability && !searchError ? query : null;
  const resolvedAvailability = activeQuery ? availability : null;
  const stayStates =
    activeQuery && resolvedAvailability
      ? new Map<string, RoomStayState>(
          roomTypes.map(
            (roomType) =>
              [
                roomType.id,
                resolveRoomStayState(roomType, activeQuery, resolvedAvailability),
              ] as const,
          ),
        )
      : null;
  const availableCount = stayStates
    ? roomTypes.filter((roomType) => stayStates.get(roomType.id)?.kind === "available").length
    : 0;

  const formKey = `${defaults.checkIn}|${defaults.checkOut}|${defaults.guests}`;

  return (
    <SiteShell>
      {/* ------------------------------------------------------------------ */}
      {/* Page heading                                                       */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative border-b border-ink/10">
        <div
          aria-hidden="true"
          className="paper-grain pointer-events-none absolute inset-0 opacity-60"
        />
        <div className="relative mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-24">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="h-px w-10 bg-brass" />
            <p className="eyebrow text-terracotta">Rooms &amp; suites</p>
          </div>

          <h1 className="mt-7 max-w-4xl font-display text-[clamp(2.9rem,6vw,5.1rem)] leading-[0.98] font-[340] tracking-[-0.035em]">
            {roomTypes.length > 0 ? `${roomTypes.length} ways` : "A few ways"} to stay.{" "}
            <span className="script-accent inline-block pb-2 text-[1.1em] leading-[0.8] font-normal text-terracotta">
              À votre façon.
            </span>
          </h1>

          <p className="mt-6 max-w-2xl font-serif text-[1.13rem] leading-[1.78] text-ink/72">
            Every room type in the house, read live from the catalogue. Choose your dates to
            see which rooms are free, what each stay costs in EGP and exactly how the total is
            made up.
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Search                                                             */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="stay-search"
        className="scroll-mt-24 border-b border-ink/10 bg-paper-deep/80 lg:scroll-mt-28"
      >
        <div className="mx-auto max-w-7xl px-6 py-12 lg:px-10 lg:py-14">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow text-terracotta">Check availability</p>
              <h2 className="mt-3 font-display text-[clamp(1.9rem,3vw,2.4rem)] leading-[1.05] font-[340] tracking-[-0.025em]">
                When would you like to stay?
              </h2>
            </div>
            <p className="max-w-sm font-sans text-[0.75rem] leading-relaxed text-ink/70 md:text-right">
              Live availability and exact pricing · Hotel time is Africa/Cairo · Up to{" "}
              {maxGuests} {maxGuests === 1 ? "guest" : "guests"} per room.
            </p>
          </div>

          <div className="mt-6 border border-brass/30 bg-paper p-5 shadow-[0_24px_60px_-46px_rgba(31,42,42,0.5)] sm:p-6">
            <StaySearchForm
              key={formKey}
              action="/rooms"
              defaults={defaults}
              minCheckIn={today}
              maxGuests={maxGuests}
            />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Results                                                            */}
      {/* ------------------------------------------------------------------ */}
      <section className="bg-paper">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow text-terracotta">
                {activeQuery ? "Availability" : "The collection"}
              </p>
              <h2 className="mt-3 font-display text-[clamp(2rem,3.4vw,2.8rem)] leading-[1.04] font-[340] tracking-[-0.025em]">
                {activeQuery ? "Rooms for your stay." : "Every room in the house."}
              </h2>
            </div>
            {activeQuery && availability ? (
              <StaySummary query={activeQuery} nightCount={availability.nightCount} />
            ) : null}
          </div>

          {searchError ? (
            <div
              role="alert"
              className="mt-8 border-l-2 border-terracotta bg-terracotta/10 px-5 py-4 font-sans text-[0.875rem] leading-relaxed text-terracotta"
            >
              <p className="font-medium">{searchError}</p>
              <p className="mt-1 text-terracotta/80">
                {parsed.status === "invalid"
                  ? "Adjust the fields above to try again."
                  : "Choose different dates to see live availability."}
              </p>
            </div>
          ) : null}

          {activeQuery && availability && availableCount === 0 ? (
            <div className="mt-8 rounded-t-[4rem] rounded-b-2xl border border-brass/30 bg-paper-deep/70 px-6 py-10 text-center">
              <StarMark className="mx-auto h-6 w-6 text-terracotta" />
              <h3 className="mt-4 font-display text-[1.7rem] leading-tight font-[360] tracking-[-0.015em]">
                No rooms are free for those nights.
              </h3>
              <p className="mx-auto mt-3 max-w-lg font-serif text-[1rem] leading-[1.7] text-ink/75">
                Try shifting your dates, shortening the stay or choosing a smaller party. The
                notes under each room explain why it could not be offered.
              </p>
              <Link
                href="#stay-search"
                className={`${buttonVariants({ variant: "secondary", size: "sm" })} mt-6`}
              >
                Adjust your dates
              </Link>
            </div>
          ) : null}

          {roomTypes.length > 0 ? (
            <div className="mt-12 grid gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
              {roomTypes.map((roomType) => (
                <RoomCard
                  key={roomType.id}
                  roomType={roomType}
                  state={stayStates?.get(roomType.id)}
                  query={activeQuery}
                />
              ))}
            </div>
          ) : (
            <div className="mt-12 rounded-2xl border border-dashed border-ink/20 bg-paper-deep/50 px-6 py-12 text-center">
              <StarMark className="mx-auto h-6 w-6 text-terracotta" />
              <p className="mt-4 font-display text-[1.5rem] font-[360] text-ink/80">
                No rooms are published yet.
              </p>
              <p className="mx-auto mt-2 max-w-md font-serif text-[1rem] leading-[1.7] text-ink/70">
                The house is preparing its room collection. Please check back shortly.
              </p>
            </div>
          )}

          <div className="mt-14 grid gap-6 border-t border-ink/10 pt-8 md:grid-cols-3">
            <p className="font-sans text-[0.75rem] leading-relaxed text-ink/70">
              Availability is live. Expired holds are released before every search, and a room
              is only shown when it is free for each night of your stay.
            </p>
            <p className="font-sans text-[0.75rem] leading-relaxed text-ink/70">
              Starting prices are the lowest base nightly rate in EGP. Choose dates to see the
              exact nightly rate for your guest count, including any seasonal override.
            </p>
            <p className="font-sans text-[0.75rem] leading-relaxed text-ink/70">
              Open a room to see the full breakdown — nightly rate, nights, subtotal, eligible
              discount, fees, total and the {formatPercent(settings.depositRatePercent)} demo
              deposit.
            </p>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
