import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuestDetailsForm } from "@/components/booking/guest-details-form";
import { PriceBreakdown } from "@/components/storefront/price-breakdown";
import { SiteShell } from "@/components/storefront/site-shell";
import { StayPolicy } from "@/components/storefront/stay-policy";
import { StaySummary } from "@/components/storefront/stay-summary";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { formatEgpFromMinor } from "@/lib/money";
import {
  searchAvailability,
  type AvailabilitySearchResult,
} from "@/modules/booking/availability";
import { BookingValidationError } from "@/modules/booking/errors";
import { getStorefrontRoomTypeBySlug } from "@/modules/storefront/catalog";
import { formatPercent } from "@/modules/storefront/format";
import {
  parseStayQuery,
  roomDetailHref,
  type RawSearchParams,
  type StayQuery,
} from "@/modules/storefront/search";
import { resolveRoomStayState, type RoomStayState } from "@/modules/storefront/stay-state";
import { getBookingSettings, getCancellationPolicy } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

type BookRoomPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<RawSearchParams>;
};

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
      title: "Book a room",
      description: "This room type is not part of the Maison Étoile collection.",
    };
  }

  return {
    title: `Book ${roomType.name}`,
    description: `Enter guest details to hold the ${roomType.name} and continue to demo checkout.`,
  };
}

export default async function BookRoomPage({ params, searchParams }: BookRoomPageProps) {
  const [{ slug }, raw] = await Promise.all([params, searchParams]);
  const roomType = await getRoomType(slug);

  if (!roomType) {
    notFound();
  }

  const parsed = parseStayQuery(raw);
  const [settings, policy] = await Promise.all([
    getBookingSettings(db),
    getCancellationPolicy(db),
  ]);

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
  const stayState: RoomStayState | null =
    activeQuery && availability
      ? resolveRoomStayState(roomType, activeQuery, availability)
      : null;
  const canBook = stayState?.kind === "available" && activeQuery && availability;
  const backHref = roomDetailHref(roomType.slug, activeQuery);

  return (
    <SiteShell>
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
            <li>
              <Link href={backHref} className="transition-colors hover:text-terracotta">
                {roomType.name}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-ink/70">
              Book
            </li>
          </ol>
        </nav>
      </div>

      <header className="mx-auto max-w-7xl px-6 pb-10 pt-8 lg:px-10 lg:pb-12">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow text-terracotta">Reserve your stay</p>
            <h1 className="mt-5 font-display text-[clamp(2.8rem,5.2vw,4.4rem)] leading-[0.99] font-[340] tracking-[-0.035em]">
              A few details, then the room is held.
            </h1>
            <p className="mt-6 max-w-2xl font-serif text-[1.1rem] leading-[1.78] text-ink/75">
              Tell us who is staying and we&apos;ll create your hold with the exact
              price shown for the {roomType.name}. Payment stays in demo mode.
            </p>
          </div>
          <div className="lg:col-span-4 lg:pb-1">
            <div className="flex flex-wrap gap-2 lg:justify-end">
              <Badge tone="sage">Up to {roomType.maxGuests} guests</Badge>
              <Badge tone="brass">{settings.holdMinutes}-minute hold</Badge>
              <Badge tone="sea">Demo payment</Badge>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-10 lg:pb-28">
        {canBook && activeQuery && availability && stayState?.kind === "available" ? (
          <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <GuestDetailsForm
                roomSlug={roomType.slug}
                query={activeQuery}
                holdMinutes={settings.holdMinutes}
              />
            </div>

            <aside className="lg:col-span-5">
              <div className="space-y-5 lg:sticky lg:top-28">
                <section
                  aria-label="Stay and price summary"
                  className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6"
                >
                  <StaySummary query={activeQuery} nightCount={availability.nightCount} />
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-[1.55rem] leading-none font-[350] tracking-[-0.02em]">
                      {roomType.name}
                    </h2>
                    <Badge tone="sage">
                      {stayState.availableRoomCount}{" "}
                      {stayState.availableRoomCount === 1 ? "room" : "rooms"} free
                    </Badge>
                  </div>

                  <PriceBreakdown quote={stayState.quote} className="mt-5" />

                  <ul className="mt-5 space-y-2 border-t border-ink/10 pt-4 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                    <li>Held for {settings.holdMinutes} minutes from when you submit.</li>
                    <li>
                      {formatPercent(settings.depositRatePercent)} demo deposit of{" "}
                      {formatEgpFromMinor(stayState.quote.depositDueMinor)} confirms the room if
                      paid before the hold ends.
                    </li>
                    <li>
                      {settings.taxesAndFeesEnabled
                        ? `Taxes and fees: ${formatEgpFromMinor(settings.feesMinor)}`
                        : "No taxes or fees configured"}
                    </li>
                    <li>No real card is charged; refreshing or retrying never extends the hold.</li>
                  </ul>

                  <Link
                    href={backHref}
                    className={`${buttonVariants({ variant: "ghost", size: "sm" })} mt-4 px-0`}
                  >
                    Back to room details
                  </Link>
                </section>
              </div>
            </aside>
          </div>
        ) : (
          <section className="mx-auto max-w-2xl rounded-2xl border border-ink/10 bg-paper p-6 text-center shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-10">
            <p className="eyebrow text-terracotta">Booking</p>
            <h2 className="mt-4 font-display text-[clamp(2rem,3.6vw,2.7rem)] leading-[1.05] font-[340] tracking-[-0.025em]">
              {searchError
                ? "Let's check your stay again."
                : stayState?.kind === "over-capacity"
                  ? `This room sleeps up to ${stayState.maxGuests} guests.`
                  : stayState?.kind === "unavailable"
                    ? "No rooms free for these dates."
                    : "Choose your dates first."}
            </h2>
            <p className="mx-auto mt-4 max-w-xl font-serif text-[1.02rem] leading-[1.75] text-ink/75">
              {searchError
                ? searchError
                : stayState?.kind === "over-capacity"
                  ? "Your party is larger than this room type can accommodate. Choose fewer guests or another room type."
                  : stayState?.kind === "unavailable"
                    ? "Every room of this type is already taken for at least one night of your stay. Try different dates, a shorter stay or another room type."
                    : "Pick your check-in, check-out and guest count on the room page to see live availability and continue to booking."}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link
                href={roomDetailHref(roomType.slug, activeQuery)}
                className={buttonVariants({ variant: "primary", size: "lg" })}
              >
                Check dates &amp; rates
              </Link>
              <Link href="/rooms" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Browse all rooms
              </Link>
            </div>
          </section>
        )}

        <div className="mt-20 border-t border-ink/10 pt-14">
          <StayPolicy settings={settings} policy={policy} />
        </div>
      </div>
    </SiteShell>
  );
}
