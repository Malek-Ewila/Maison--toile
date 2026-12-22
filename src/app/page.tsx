import type { Metadata } from "next";
import Link from "next/link";
import { StarMark } from "@/components/brand-mark";
import { RoomMotif, starPoints } from "@/components/room-motif";
import { RoomCard } from "@/components/storefront/room-card";
import { SiteShell } from "@/components/storefront/site-shell";
import { StaySearchForm } from "@/components/storefront/stay-search-form";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { formatEgpFromMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import { hotelDateString } from "@/modules/booking/dates";
import { listStorefrontRoomTypes } from "@/modules/storefront/catalog";
import { formatPercent } from "@/modules/storefront/format";
import { getBookingSettings } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "A quiet corner of Cairo",
  description:
    "Maison Étoile is a fictional boutique hotel in Garden City, Cairo: eighteen rooms and suites, live availability, exact EGP rates and unhurried stays.",
};

export default async function HomePage() {
  const [roomTypes, settings] = await Promise.all([
    listStorefrontRoomTypes(),
    getBookingSettings(db),
  ]);

  const today = hotelDateString(new Date(), settings.hotelTimezone);
  const totalRooms = roomTypes.reduce((total, roomType) => total + roomType.roomCount, 0);
  const maxGuests = Math.max(1, ...roomTypes.map((roomType) => roomType.maxGuests));
  const featuredRooms = roomTypes.slice(0, 3);
  const depositLabel = formatPercent(settings.depositRatePercent);
  const feesLabel = settings.taxesAndFeesEnabled
    ? `Taxes & fees ${formatEgpFromMinor(settings.feesMinor)}`
    : "No taxes or fees";

  return (
    <SiteShell>
      {/* ------------------------------------------------------------------ */}
      {/* Hero                                                               */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="paper-grain pointer-events-none absolute inset-0 opacity-70"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-6 pb-20 pt-10 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:pb-28 lg:pt-14">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="h-px w-10 bg-brass" />
              <p className="eyebrow text-terracotta">Garden City · Cairo · {totalRooms} rooms</p>
            </div>

            <h1 className="mt-8 font-display text-[clamp(3rem,7.2vw,6.4rem)] font-[340] leading-[0.95] tracking-[-0.035em] text-ink">
              A quiet corner
              <span className="block">of Cairo, bathed</span>
              <span className="block">
                in{" "}
                <span className="script-accent inline-block pb-2 pr-1 text-[1.1em] leading-[0.8] font-normal tracking-[-0.01em] text-terracotta">
                  afternoon light.
                </span>
              </span>
            </h1>

            <p className="mt-8 max-w-xl font-serif text-[1.15rem] leading-[1.72] text-ink/78">
              Tucked behind a garden wall in Garden City, Maison Étoile is a small boutique
              house of {totalRooms} rooms and suites — a place for unhurried breakfasts,
              brass-lit evenings and the pleasant feeling that Cairo is moving at your pace.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
              <a href="#plan" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Plan your stay
                <span aria-hidden="true" className="font-serif text-base leading-none">
                  ↓
                </span>
              </a>
              <Link
                href="/rooms"
                className="group inline-flex items-center gap-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-deep-sea transition-colors hover:text-terracotta"
              >
                Browse the rooms
                <span
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-editorial group-hover:translate-x-1"
                >
                  →
                </span>
              </Link>
            </div>

            <p className="mt-5 max-w-lg font-sans text-[0.75rem] leading-relaxed text-ink/70">
              Live availability, exact EGP rates, a {settings.holdMinutes}-minute hold and demo
              checkout. No real card is ever charged.
            </p>

            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-brass/35 pt-6">
              {[
                { value: String(totalRooms).padStart(2, "0"), label: "Rooms & suites" },
                { value: String(roomTypes.length).padStart(2, "0"), label: "Room types" },
                { value: "01", label: "Courtyard garden" },
              ].map((stat) => (
                <div key={stat.label}>
                  <dd className="font-display text-[2rem] leading-none font-[350] tracking-[-0.02em] text-deep-sea">
                    {stat.value}
                  </dd>
                  <dt className="mt-2 font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/70">
                    {stat.label}
                  </dt>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative lg:col-span-5">
            <div className="relative mx-auto max-w-md lg:max-w-none">
              <span
                aria-hidden="true"
                className="script-accent absolute -left-4 top-6 z-20 hidden -rotate-[8deg] text-5xl text-terracotta lg:block xl:-left-10 xl:text-6xl"
              >
                Bienvenue
              </span>

              <figure className="relative ml-auto w-[86%] overflow-hidden rounded-t-[13rem] rounded-b-[1.25rem] bg-deep-sea shadow-[0_36px_80px_-36px_rgba(31,42,42,0.6)] sm:w-[76%] lg:w-full">
                <div className="relative aspect-[4/5]">
                  <svg
                    viewBox="0 0 480 600"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                    className="absolute inset-0 h-full w-full"
                  >
                    <rect width="480" height="600" fill="#163F43" />

                    {/* Quiet lattice behind the arch */}
                    <g stroke="#F3EBDD" strokeOpacity="0.08" strokeWidth="1">
                      {Array.from({ length: 8 }, (_, index) => (
                        <line
                          key={`v-${index}`}
                          x1={40 + index * 60}
                          y1="0"
                          x2={40 + index * 60}
                          y2="600"
                        />
                      ))}
                      {Array.from({ length: 10 }, (_, index) => (
                        <line
                          key={`h-${index}`}
                          x1="0"
                          y1={30 + index * 60}
                          x2="480"
                          y2={30 + index * 60}
                        />
                      ))}
                    </g>

                    {/* Brass sun rising behind the arch */}
                    <circle cx="240" cy="150" r="104" fill="#A9854F" />
                    <circle
                      cx="240"
                      cy="150"
                      r="128"
                      fill="none"
                      stroke="#F3EBDD"
                      strokeOpacity="0.3"
                    />
                    <circle
                      cx="240"
                      cy="150"
                      r="154"
                      fill="none"
                      stroke="#A9854F"
                      strokeOpacity="0.55"
                      strokeDasharray="2 9"
                    />

                    {/* The arch */}
                    <path
                      d="M96 600V316a144 144 0 0 1 288 0v284Z"
                      fill="#163F43"
                      stroke="#A9854F"
                      strokeWidth="2"
                    />
                    <path
                      d="M132 600V324a108 108 0 0 1 216 0v276Z"
                      fill="#19464b"
                      stroke="#F3EBDD"
                      strokeOpacity="0.35"
                      strokeWidth="1.2"
                    />

                    {/* Hanging lantern */}
                    <line
                      x1="240"
                      y1="216"
                      x2="240"
                      y2="318"
                      stroke="#A9854F"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M240 312l26 18-10 44h-32l-10-44 26-18Z"
                      fill="#A9854F"
                      stroke="#F3EBDD"
                      strokeOpacity="0.5"
                    />
                    <circle cx="240" cy="348" r="12" fill="#F3EBDD" fillOpacity="0.92" />
                    <line
                      x1="240"
                      y1="374"
                      x2="240"
                      y2="406"
                      stroke="#A9854F"
                      strokeWidth="1.2"
                    />
                    <polygon points={starPoints(240, 420, 16, 6)} fill="#A9854F" />

                    {/* Small stars in the spandrels */}
                    <g fill="#F3EBDD" fillOpacity="0.55">
                      <circle cx="48" cy="72" r="2.2" />
                      <circle cx="432" cy="72" r="2.2" />
                      <circle cx="48" cy="236" r="2.2" />
                      <circle cx="432" cy="236" r="2.2" />
                      <circle cx="76" cy="152" r="1.6" />
                      <circle cx="404" cy="152" r="1.6" />
                    </g>
                  </svg>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink via-ink/85 to-transparent px-7 pb-7 pt-28 text-paper">
                    <p className="eyebrow text-brass">The courtyard</p>
                    <p className="mt-3 font-display text-[1.65rem] leading-[1.18] font-[350]">
                      Under the arches,
                      <br />
                      <span className="script-accent text-[1.25em] text-paper/90">
                        the city grows quiet.
                      </span>
                    </p>
                  </div>
                </div>
                <figcaption className="sr-only">
                  Original illustration of a brass-lit Moorish arch in deep sea green.
                </figcaption>
              </figure>

              <div className="absolute bottom-12 left-0 z-10 hidden w-44 border border-brass/45 bg-paper p-5 shadow-[0_18px_40px_-24px_rgba(31,42,42,0.5)] sm:block lg:-left-8 xl:-left-14">
                <StarMark className="h-6 w-6 text-terracotta" />
                <p className="mt-4 font-display text-[2.1rem] leading-none font-[350] tracking-[-0.02em]">
                  {totalRooms}
                </p>
                <p className="mt-2 font-sans text-[0.625rem] font-medium uppercase leading-[1.6] tracking-[0.18em] text-ink/70">
                  Rooms &amp; suites
                  <br />
                  no two alike
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Availability search                                                */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="plan"
        className="relative scroll-mt-24 overflow-hidden border-y border-ink/10 bg-deep-sea text-paper lg:scroll-mt-28"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-1/2 h-72 w-72 -translate-y-1/2 rounded-full border border-brass/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-brass/15"
        />

        <div className="relative mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-20">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
            <div className="lg:col-span-4">
              <p className="eyebrow text-brass">Plan your stay</p>
              <h2 className="mt-4 font-display text-[clamp(2.2rem,3.4vw,3rem)] leading-[1.04] font-[340] tracking-[-0.03em] text-paper">
                Choose your nights.
              </h2>
              <p className="mt-4 max-w-sm font-serif text-[1.05rem] leading-[1.72] text-paper/70">
                Live availability from the house, exact nightly rates for every guest count and a
                breakdown you can read before you commit.
              </p>
            </div>

            <div className="lg:col-span-8">
              <div className="border border-brass/35 bg-paper p-5 text-ink shadow-[0_30px_70px_-40px_rgba(0,0,0,0.75)] sm:p-7">
                <StaySearchForm action="/rooms" minCheckIn={today} maxGuests={maxGuests} />
              </div>

              <ul className="mt-5 flex flex-wrap gap-x-7 gap-y-2 font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-paper/70">
                <li>{depositLabel} deposit</li>
                <li>{settings.holdMinutes}-minute hold</li>
                <li>{feesLabel}</li>
                <li>{settings.autoConfirmOnline ? "Instant confirmation" : "Staff-reviewed"}</li>
              </ul>

              <p className="mt-4 font-sans text-[0.72rem] leading-relaxed text-paper/65">
                Already have a reference?{" "}
                <Link
                  href="/lookup"
                  className="font-semibold uppercase tracking-[0.14em] text-paper underline decoration-brass/60 underline-offset-4 transition-colors hover:text-brass"
                >
                  Find your booking
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Credo strip                                                        */}
      {/* ------------------------------------------------------------------ */}
      <section aria-label="The house in brief" className="border-b border-ink/10 bg-paper-deep">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10 sm:grid-cols-3 sm:gap-0 lg:px-10">
          {[
            {
              label: "The rooms",
              text: "From garden-side classics to a top-floor terrace suite, each with its own proportions and mood.",
            },
            {
              label: "The courtyard",
              text: "Breakfast under the arcades, mint tea at four, lanterns at dusk.",
            },
            {
              label: "The promise",
              text: `A ${depositLabel} deposit, a ${settings.holdMinutes}-minute hold and exact EGP totals before you commit.`,
            },
          ].map((item, index) => (
            <div
              key={item.label}
              className={cn(
                "sm:px-7",
                index > 0 && "sm:border-l sm:border-ink/10",
                index === 0 && "sm:pl-0",
                index === 2 && "sm:pr-0",
              )}
            >
              <p className="eyebrow text-terracotta">{item.label}</p>
              <p className="mt-3 font-serif text-[1.02rem] leading-[1.65] text-ink/80">
                {item.text}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* The house                                                          */}
      {/* ------------------------------------------------------------------ */}
      <section id="house" className="scroll-mt-24 lg:scroll-mt-28">
        <div className="mx-auto grid max-w-7xl gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-10 lg:px-10 lg:py-32">
          <div className="lg:col-span-4">
            <p className="eyebrow text-terracotta">01 — The house</p>
            <p className="script-accent mt-6 text-5xl text-terracotta">La maison</p>
            <h2 className="mt-6 max-w-sm font-display text-[clamp(2.4rem,4.2vw,3.5rem)] leading-[1.04] font-[340] tracking-[-0.028em]">
              A small hotel with a long memory.
            </h2>
            <div aria-hidden="true" className="mt-8 flex items-center gap-3">
              <StarMark className="h-4 w-4 text-brass" />
              <span className="hairline w-24" />
            </div>
          </div>

          <div className="lg:col-span-7 lg:col-start-6">
            <p className="font-serif text-[1.18rem] leading-[1.82] text-ink/85 first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:font-display first-letter:text-[4.9rem] first-letter:leading-[0.72] first-letter:font-[350] first-letter:text-terracotta">
              Maison Étoile began as a family townhouse on a quiet Garden City street, where
              jacaranda branches reach over the garden wall and the afternoon arrives slowly.
              We kept the proportions, the high ceilings and the old tiled floors, then added
              eighteen rooms, a courtyard and a kitchen that believes breakfast should never
              be rushed.
            </p>
            <p className="mt-6 font-serif text-[1.1rem] leading-[1.82] text-ink/75">
              Every room is a little different. Some look onto the garden; others watch the
              Nile turn gold in the late afternoon. All of them share the same instinct for
              quiet comfort: linen that softens with every wash, water kept cold by the bed,
              and staff who remember how you take your coffee.
            </p>

            <blockquote className="mt-10 border-l border-brass pl-6">
              <p className="font-display text-[1.65rem] leading-[1.32] font-[340] italic tracking-[-0.01em] text-ink/90">
                “The best evenings are the ones you didn’t plan — a chair in the courtyard, a
                glass of karkadeh, the city humming softly beyond the wall.”
              </p>
              <footer className="eyebrow mt-4 text-ink/70">A note from the guest book</footer>
            </blockquote>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Selected rooms                                                     */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="rooms"
        className="scroll-mt-24 border-y border-ink/10 bg-paper-deep/70 lg:scroll-mt-28"
      >
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow text-terracotta">02 — Rooms &amp; suites</p>
              <h2 className="mt-5 max-w-3xl font-display text-[clamp(2.5rem,4.8vw,4.1rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
                {roomTypes.length > 0 ? `${roomTypes.length} ways` : "A few ways"} to stay.{" "}
                <span className="script-accent inline-block pb-2 text-[1.12em] leading-[0.82] font-normal text-terracotta">
                  À votre façon.
                </span>
              </h2>
            </div>
            <p className="max-w-xs font-serif text-[1rem] leading-[1.7] text-ink/75 md:pb-1 md:text-right">
              A first look at the collection, read live from the house. Starting rates are EGP
              per night; choose dates for exact totals and availability.
            </p>
          </div>

          {featuredRooms.length > 0 ? (
            <div className="mt-14 grid gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
              {featuredRooms.map((roomType) => (
                <RoomCard key={roomType.id} roomType={roomType} />
              ))}
            </div>
          ) : (
            <div className="mt-14 rounded-2xl border border-dashed border-ink/20 bg-paper px-6 py-12 text-center">
              <StarMark className="mx-auto h-6 w-6 text-terracotta" />
              <p className="mt-4 font-display text-[1.5rem] font-[360] text-ink/80">
                The room collection is being prepared.
              </p>
              <p className="mx-auto mt-2 max-w-md font-serif text-[1rem] leading-[1.7] text-ink/70">
                Please check back shortly, or try a stay search above to see what is available.
              </p>
            </div>
          )}

          <div className="mt-12 flex flex-wrap items-center justify-between gap-5 border-t border-ink/10 pt-8">
            <p className="max-w-xl font-sans text-[0.75rem] leading-relaxed text-ink/70">
              Rates cover the exact guest count booked. A single best percentage offer may
              apply; offers never stack. All amounts are in EGP.
            </p>
            <Link href="/rooms" className={buttonVariants({ variant: "primary", size: "lg" })}>
              Browse all rooms &amp; suites
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Closing invitation                                                 */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden bg-paper">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-20 lg:grid-cols-12 lg:px-10 lg:py-24">
          <div className="lg:col-span-7">
            <p className="eyebrow text-terracotta">Your stay</p>
            <h2 className="mt-5 max-w-2xl font-display text-[clamp(2.3rem,4vw,3.5rem)] leading-[1.05] font-[340] tracking-[-0.03em]">
              Tell us when you are coming.{" "}
              <span className="script-accent inline-block pb-2 text-[1.08em] leading-[0.82] font-normal text-terracotta">
                We will keep the light on.
              </span>
            </h2>
            <p className="mt-6 max-w-xl font-serif text-[1.08rem] leading-[1.75] text-ink/70">
              Search live availability, read every line of the price, hold your room for{" "}
              {settings.holdMinutes} minutes and finish at demo checkout — no real payment is
              taken.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href="#plan" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Plan your stay
              </a>
              <Link
                href="/rooms"
                className="inline-flex items-center gap-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-deep-sea transition-colors hover:text-terracotta"
              >
                See every room
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-4 lg:col-start-9">
            <div className="relative overflow-hidden rounded-t-[5rem] rounded-b-2xl border border-brass/30 bg-deep-sea">
              <div className="aspect-[4/3]">
                <RoomMotif motif="terrace" />
              </div>
              <div className="border-t border-brass/25 p-5 text-paper">
                <StarMark className="h-5 w-5 text-brass" />
                <p className="mt-3 font-display text-[1.3rem] leading-tight font-[360]">
                  Garden City, Cairo
                </p>
                <p className="mt-2 font-serif text-[0.95rem] leading-[1.65] text-paper/75">
                  Eighteen rooms, one courtyard and a standing invitation to slow down.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
