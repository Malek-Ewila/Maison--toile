import Link from "next/link";
import { StarMark, Wordmark } from "@/components/brand-mark";
import { RoomMotif, starPoints } from "@/components/room-motif";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { lowestNightlyRateMinor, roomTypeSeeds } from "@/content/catalog";
import { formatEgpFromMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "#house", label: "The house" },
  { href: "#rooms", label: "Rooms & suites" },
  { href: "#foundation", label: "The project" },
];

const roomCardLayout = [
  "md:col-span-3",
  "md:col-span-3",
  "md:col-span-2",
  "md:col-span-2",
  "md:col-span-2",
];

const roomCardAspect = [
  "aspect-[5/4]",
  "aspect-[5/4]",
  "aspect-[4/3]",
  "aspect-[4/3]",
  "aspect-[4/3]",
];

const palette = [
  { name: "Paper", hex: "#F3EBDD", swatch: "bg-paper" },
  { name: "Paper deep", hex: "#E7DBC7", swatch: "bg-paper-deep" },
  { name: "Ink", hex: "#1F2A2A", swatch: "bg-ink" },
  { name: "Deep sea", hex: "#163F43", swatch: "bg-deep-sea" },
  { name: "Terracotta", hex: "#A64A33", swatch: "bg-terracotta" },
  { name: "Sage", hex: "#74816E", swatch: "bg-sage" },
  { name: "Brass", hex: "#A9854F", swatch: "bg-brass" },
];

const chapters = [
  {
    number: "01",
    title: "The foundation",
    status: "Complete · Day 1",
    current: true,
    body: "MySQL schema and migrations, eighteen seeded rooms, staff identity with receptionist and administrator roles, and the editorial design language on this page.",
  },
  {
    number: "02",
    title: "The booking kernel",
    status: "Next · Day 2",
    current: false,
    body: "Live availability, occupancy-based nightly rates, a fifteen-minute hold on every online booking, and a flat 25% demo deposit confirmed in EGP.",
  },
  {
    number: "03",
    title: "Guest care & operations",
    status: "Later",
    current: false,
    body: "Guest reference lookup, cancellation review by staff, phone bookings, room blocks, offers and the revenue report.",
  },
];

export default function HomePage() {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-deep-sea focus:px-5 focus:py-3 focus:font-sans focus:text-xs focus:uppercase focus:tracking-[0.18em] focus:text-paper"
      >
        Skip to content
      </a>

      {/* ------------------------------------------------------------------ */}
      {/* Header                                                             */}
      {/* ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-40 border-b border-brass/25 bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-6 lg:px-10 lg:py-8">
          <Link href="/" aria-label="Maison Étoile — home" className="shrink-0">
            <Wordmark />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-9 lg:flex">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="font-sans text-[0.6875rem] font-medium uppercase tracking-[0.22em] text-ink/65 transition-colors duration-300 hover:text-terracotta"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <Link
            href="/staff/login"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "shrink-0 px-4 sm:px-5")}
          >
            <span className="hidden sm:inline">Staff entrance</span>
            <span className="sm:hidden">Staff</span>
          </Link>
        </div>
      </header>

      <main id="main">
        {/* ---------------------------------------------------------------- */}
        {/* Hero                                                             */}
        {/* ---------------------------------------------------------------- */}
        <section className="relative">
          <div
            aria-hidden="true"
            className="paper-grain pointer-events-none absolute inset-0 opacity-70"
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-6 pb-20 pt-8 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:pb-28 lg:pt-12">
            <div className="lg:col-span-7">
              <div className="flex items-center gap-4">
                <span aria-hidden="true" className="h-px w-10 bg-brass" />
                <p className="eyebrow text-terracotta">Garden City · Cairo · Eighteen rooms</p>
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
                house of eighteen rooms and suites — a place for unhurried breakfasts, brass-lit
                evenings and the pleasant feeling that Cairo is moving at your pace.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                <a href="#house" className={buttonVariants({ variant: "primary", size: "lg" })}>
                  Step inside
                  <span aria-hidden="true" className="font-serif text-base leading-none">
                    ↓
                  </span>
                </a>
                <a
                  href="#rooms"
                  className="group inline-flex items-center gap-2 font-sans text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-deep-sea transition-colors hover:text-terracotta"
                >
                  Preview the rooms
                  <span
                    aria-hidden="true"
                    className="transition-transform duration-300 ease-editorial group-hover:translate-x-1"
                  >
                    →
                  </span>
                </a>
              </div>

              <p className="mt-5 font-sans text-[0.75rem] leading-relaxed text-ink/55">
                Online reservations are being prepared for our next chapter.
              </p>

              <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-brass/35 pt-6">
                {[
                  { value: "18", label: "Rooms & suites" },
                  { value: "05", label: "Room types" },
                  { value: "01", label: "Courtyard garden" },
                ].map((stat) => (
                  <div key={stat.label}>
                    <dd className="font-display text-[2rem] font-[350] leading-none tracking-[-0.02em] text-deep-sea">
                      {stat.value}
                    </dd>
                    <dt className="mt-2 font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/55">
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
                      <polygon
                        points={starPoints(240, 420, 16, 6)}
                        fill="#A9854F"
                      />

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
                    18
                  </p>
                  <p className="mt-2 font-sans text-[0.625rem] font-medium uppercase leading-[1.6] tracking-[0.18em] text-ink/60">
                    Rooms &amp; suites
                    <br />
                    no two alike
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Credo strip                                                      */}
        {/* ---------------------------------------------------------------- */}
        <section aria-label="The house in brief" className="border-y border-ink/10 bg-paper-deep">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10 sm:grid-cols-3 sm:gap-0 lg:px-10">
            {[
              {
                label: "The rooms",
                text: "Five room types, from garden-side classics to a top-floor terrace suite.",
              },
              {
                label: "The courtyard",
                text: "Breakfast under the arcades, mint tea at four, lanterns at dusk.",
              },
              {
                label: "The promise",
                text: "Reserved in moments, held for fifteen minutes, confirmed with a quarter deposit.",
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
                <p className="mt-3 font-serif text-[1.02rem] leading-[1.65] text-ink/80">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* The house                                                        */}
        {/* ---------------------------------------------------------------- */}
        <section id="house" className="scroll-mt-24 lg:scroll-mt-28">
          <div className="mx-auto grid max-w-7xl gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-10 lg:px-10 lg:py-32">
            <div className="lg:col-span-4">
              <p className="eyebrow text-terracotta">01 — The house</p>
              <p className="script-accent mt-6 text-5xl text-terracotta">La maison</p>
              <h2 className="mt-6 max-w-sm font-display text-[clamp(2.4rem,4.2vw,3.5rem)] font-[340] leading-[1.04] tracking-[-0.028em]">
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
                <footer className="eyebrow mt-4 text-ink/50">A note from the guest book</footer>
              </blockquote>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Rooms preview                                                    */}
        {/* ---------------------------------------------------------------- */}
        <section id="rooms" className="scroll-mt-24 border-y border-ink/10 bg-paper-deep/70 lg:scroll-mt-28">
          <div className="mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="eyebrow text-terracotta">02 — Rooms &amp; suites</p>
                <h2 className="mt-5 max-w-3xl font-display text-[clamp(2.5rem,4.8vw,4.1rem)] font-[340] leading-[1.02] tracking-[-0.03em]">
                  Five ways to stay.{" "}
                  <span className="script-accent inline-block pb-2 text-[1.12em] leading-[0.82] font-normal text-terracotta">
                    À votre façon.
                  </span>
                </h2>
              </div>
              <p className="max-w-xs font-serif text-[1rem] leading-[1.7] text-ink/65 md:pb-1 md:text-right">
                A first look at the collection. Base nightly rates in EGP — live booking and the
                full availability calendar arrive in Day 2.
              </p>
            </div>

            <div className="mt-14 grid grid-cols-1 gap-x-6 gap-y-14 md:grid-cols-6">
              {roomTypeSeeds.map((roomType, index) => (
                <article
                  key={roomType.slug}
                  className={cn("flex flex-col", roomCardLayout[index])}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-ink/45">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/50">
                      {roomType.roomLabels.length}{" "}
                      {roomType.roomLabels.length === 1 ? "room" : "rooms"}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "relative mt-4 overflow-hidden border border-brass/25 bg-deep-sea",
                      roomCardAspect[index],
                      index < 2 ? "rounded-t-[6.5rem] rounded-b-xl" : "rounded-t-[1.25rem] rounded-b-xl",
                    )}
                  >
                    <RoomMotif motif={roomType.motif} />
                    <span className="absolute left-4 top-4 rounded-full border border-paper/25 bg-deep-sea/70 px-3 py-1 font-sans text-[0.5625rem] font-medium uppercase tracking-[0.18em] text-paper/80">
                      Illustration
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col pt-5">
                    <p className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-terracotta">
                      {roomType.tagline}
                    </p>
                    <h3 className="mt-2.5 font-display text-[1.7rem] leading-[1.1] font-[360] tracking-[-0.02em]">
                      {roomType.name}
                    </h3>
                    <p className="mt-3 flex-1 font-serif text-[1rem] leading-[1.68] text-ink/72">
                      {roomType.description}
                    </p>

                    <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-ink/10 pt-4">
                      <div>
                        <p className="font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/45">
                          From
                        </p>
                        <p className="mt-1 font-display text-[1.4rem] leading-none font-[380] text-deep-sea">
                          {formatEgpFromMinor(lowestNightlyRateMinor(roomType))}
                          <span className="ml-1 font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-ink/50">
                            / night
                          </span>
                        </p>
                      </div>
                      <Badge tone="sage">Up to {roomType.maxGuests} guests</Badge>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <p className="mt-12 font-sans text-[0.75rem] leading-relaxed text-ink/50">
              Rates are shown for guidance and cover the exact guest count booked. A single best
              percentage offer may apply; offers never stack.
            </p>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Foundation ledger                                                */}
        {/* ---------------------------------------------------------------- */}
        <section id="foundation" className="relative scroll-mt-24 overflow-hidden bg-deep-sea text-paper lg:scroll-mt-28">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-brass/20"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full border border-brass/20"
          />

          <div className="relative mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
            <div className="grid gap-14 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-5">
                <p className="eyebrow text-brass">03 — The project</p>
                <p className="script-accent mt-6 text-5xl text-brass">Petit à petit</p>
                <h2 className="mt-6 max-w-md font-display text-[clamp(2.4rem,4.3vw,3.7rem)] font-[340] leading-[1.04] tracking-[-0.03em] text-paper">
                  Built like a house: one considered chapter at a time.
                </h2>
                <p className="mt-6 max-w-md font-serif text-[1.08rem] leading-[1.8] text-paper/75">
                  Maison Étoile is a working prototype, not a finished booking site. Day 1 lays
                  the ground — the data model, the staff identity and the design language you
                  are reading now. The reservation engine follows next.
                </p>
                <div className="mt-8 flex items-center gap-3">
                  <StarMark className="h-4 w-4 text-brass" />
                  <span className="h-px w-28 bg-gradient-to-r from-brass/70 to-transparent" />
                </div>
              </div>

              <ol className="lg:col-span-6 lg:col-start-7">
                {chapters.map((chapter) => (
                  <li
                    key={chapter.number}
                    className="grid gap-4 border-t border-paper/15 py-7 first:border-t-0 first:pt-0 sm:grid-cols-[3.5rem_1fr]"
                  >
                    <span className="script-accent text-4xl leading-none text-brass">
                      {chapter.number}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <h3 className="font-display text-[1.55rem] leading-none font-[360] tracking-[-0.015em] text-paper">
                          {chapter.title}
                        </h3>
                        <Badge
                          tone="brass"
                          className={cn(
                            "border-solid",
                            chapter.current
                              ? "border-brass/60 bg-brass/15 text-paper"
                              : "border-paper/20 bg-transparent text-paper/60",
                          )}
                        >
                          {chapter.status}
                        </Badge>
                      </div>
                      <p className="mt-3 max-w-xl font-serif text-[1.02rem] leading-[1.72] text-paper/70">
                        {chapter.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* Typography specimens */}
            <div className="mt-20 border-t border-paper/15 pt-12">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <p className="eyebrow text-brass">The design language</p>
                <p className="max-w-md font-serif text-[0.98rem] leading-[1.65] text-paper/60 sm:text-right">
                  Editorial serif-led typography with a restrained script accent; functional
                  sans-serif for the staff tools that follow.
                </p>
              </div>

              <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border-t border-paper/15 pt-5">
                  <p className="font-display text-[2.4rem] leading-none font-[340] tracking-[-0.02em]">
                    Fraunces
                  </p>
                  <p className="mt-4 font-sans text-[0.625rem] font-medium uppercase tracking-[0.2em] text-paper/50">
                    Display serif · headlines
                  </p>
                </div>
                <div className="border-t border-paper/15 pt-5">
                  <p className="font-serif text-[2.1rem] leading-none italic">Newsreader</p>
                  <p className="mt-4 font-sans text-[0.625rem] font-medium uppercase tracking-[0.2em] text-paper/50">
                    Editorial serif · body copy
                  </p>
                </div>
                <div className="border-t border-paper/15 pt-5">
                  <p className="script-accent text-[2.9rem] leading-none text-brass">Pinyon Script</p>
                  <p className="mt-4 font-sans text-[0.625rem] font-medium uppercase tracking-[0.2em] text-paper/50">
                    Script · decorative accent only
                  </p>
                </div>
                <div className="border-t border-paper/15 pt-5">
                  <p className="font-sans text-[2rem] leading-none font-semibold tracking-[-0.02em]">
                    DM Sans
                  </p>
                  <p className="mt-4 font-sans text-[0.625rem] font-medium uppercase tracking-[0.2em] text-paper/50">
                    Sans-serif · functional UI
                  </p>
                </div>
              </div>

              <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-7">
                {palette.map((color) => (
                  <li key={color.name} className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-10 w-10 shrink-0 rounded-full border border-paper/25",
                        color.swatch,
                      )}
                    />
                    <span>
                      <span className="block font-sans text-[0.7rem] font-medium text-paper/85">
                        {color.name}
                      </span>
                      <span className="mt-0.5 block font-sans text-[0.625rem] uppercase tracking-[0.1em] text-paper/45">
                        {color.hex}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      {/* ------------------------------------------------------------------ */}
      {/* Footer                                                             */}
      {/* ------------------------------------------------------------------ */}
      <footer className="relative overflow-hidden bg-deep-sea text-paper">
        <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 lg:grid-cols-12 lg:px-10 lg:py-20">
          <div className="lg:col-span-5">
            <Wordmark tone="paper" />
            <p className="mt-6 max-w-sm font-serif text-[1.05rem] leading-[1.75] text-paper/72">
              A fictional boutique hotel in Garden City, Cairo — eighteen rooms, one courtyard
              and a great deal of afternoon light.
            </p>
            <p className="script-accent mt-8 text-4xl text-brass">À bientôt.</p>
          </div>

          <div className="lg:col-span-3 lg:col-start-7">
            <p className="eyebrow text-paper/45">Wander</p>
            <ul className="mt-5 space-y-3 font-serif text-[1.02rem] text-paper/80">
              {navItems.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="transition-colors duration-300 hover:text-brass"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <Link
                  href="/staff/login"
                  className="transition-colors duration-300 hover:text-brass"
                >
                  Staff entrance
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <p className="eyebrow text-paper/45">Staff</p>
            <p className="mt-5 font-serif text-[1rem] leading-[1.7] text-paper/70">
              Reception and administration sign in with a staff account. Guests never need an
              account — a booking reference and email are enough.
            </p>
            <Link
              href="/staff/login"
              className={cn(buttonVariants({ variant: "onDark", size: "sm" }), "mt-5")}
            >
              Staff entrance
            </Link>
          </div>
        </div>

        <div className="border-t border-paper/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-6 font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-paper/45 sm:flex-row sm:items-center sm:justify-between lg:px-10">
            <p>© 2026 Maison Étoile · Fictional demo property</p>
            <p>Day 1 foundation · Booking arrives in Day 2</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
