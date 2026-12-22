import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookingAccessGate } from "@/components/booking/booking-access-gate";
import { BookingCancellationSection } from "@/components/booking/booking-cancellation-section";
import { BookingSummaryCard } from "@/components/booking/booking-summary-card";
import { CopyReferenceButton } from "@/components/booking/copy-reference-button";
import { SiteShell } from "@/components/storefront/site-shell";
import { StarMark } from "@/components/brand-mark";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { readGuestAccessGrant } from "@/lib/guest-access";
import { formatEgpFromMinor } from "@/lib/money";
import { loadGuestBookingView } from "@/modules/booking/guest-flow";
import { isGuestGrantForBooking } from "@/modules/guest-access/token";
import { formatHotelDateTime, formatPercent } from "@/modules/storefront/format";
import { getBookingSettings } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

type ConfirmationPageProps = {
  params: Promise<{ reference: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Booking confirmed",
    description: "Your Maison Étoile reservation is confirmed.",
    robots: { index: false, follow: false },
  };
}

export default async function ConfirmationPage({ params }: ConfirmationPageProps) {
  const { reference } = await params;
  const now = new Date();

  const [grant, booking] = await Promise.all([
    readGuestAccessGrant({ now }),
    loadGuestBookingView(reference, { now }),
  ]);

  if (!booking || !isGuestGrantForBooking(grant, booking)) {
    return <BookingAccessGate reference={reference} />;
  }

  if (booking.status !== "confirmed") {
    redirect(`/booking/${encodeURIComponent(booking.reference)}`);
  }

  const settings = await getBookingSettings(db);
  const timeZone = settings.hotelTimezone;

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
            <li aria-current="page" className="text-ink/70">
              Confirmation {booking.reference}
            </li>
          </ol>
        </nav>
      </div>

      <header className="mx-auto max-w-7xl px-6 pb-10 pt-8 lg:px-10 lg:pb-12">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow flex items-center gap-3 text-terracotta">
              <StarMark className="h-4 w-4 text-brass" />
              Reservation confirmed
            </p>
            <h1 className="mt-5 font-display text-[clamp(2.8rem,5.4vw,4.6rem)] leading-[0.98] font-[340] tracking-[-0.035em]">
              Your stay is{" "}
              <span className="script-accent inline-block pb-2 pr-1 text-[1.08em] leading-[0.82] font-normal tracking-[-0.01em] text-terracotta">
                confirmed.
              </span>
            </h1>
            <p className="mt-6 max-w-2xl font-serif text-[1.08rem] leading-[1.78] text-ink/75">
              Your demo deposit settled before the hold ended, so your room is
              confirmed and the price snapshot below is locked in for your stay.
            </p>
          </div>

          <div className="lg:col-span-4 lg:pb-1">
            <Badge tone="sage">Confirmed</Badge>
            <p className="mt-3 font-sans text-[0.72rem] leading-relaxed text-ink/65">
              No real payment was taken and this demo sends no confirmation
              email. Copy your reference now so you can look the booking up
              later.
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-10 lg:pb-28">
        <section
          aria-label="Reservation reference"
          className="rounded-t-[4rem] rounded-b-2xl border border-brass/35 bg-paper-deep/60 p-6 shadow-[0_24px_60px_-46px_rgba(31,42,42,0.5)] sm:p-8"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="eyebrow text-terracotta">Reservation reference</p>
              <p className="mt-4 select-all font-display text-[clamp(2rem,4.6vw,3.4rem)] leading-none font-[380] tracking-[0.02em] text-deep-sea">
                {booking.reference}
              </p>
              <p className="mt-4 max-w-xl font-serif text-[1rem] leading-[1.7] text-ink/75">
                To view this booking again, enter this reference together with{" "}
                <span className="font-medium text-ink">{booking.guestEmail}</span>{" "}
                on the booking lookup page. Both must match.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <CopyReferenceButton reference={booking.reference} />
              <Link
                href={`/lookup?reference=${encodeURIComponent(booking.reference)}`}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Lookup page
              </Link>
            </div>
          </div>
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-6 lg:col-span-7">
            <section className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6">
              <p className="eyebrow text-terracotta">Confirmation details</p>
              <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
                Everything is in order.
              </h2>

              <dl className="mt-5 space-y-3 border-t border-ink/10 pt-4 font-sans text-[0.8125rem] text-ink/80">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <dt>Status</dt>
                  <dd>
                    <Badge tone="sage">Confirmed</Badge>
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <dt>Lead guest</dt>
                  <dd className="text-right font-medium text-ink">
                    {booking.guestName}
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <dt>Room</dt>
                  <dd className="text-right font-medium text-ink">
                    {booking.roomTypeName} · Room {booking.roomLabel}
                  </dd>
                </div>
                {booking.confirmedAt ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <dt>Confirmed</dt>
                    <dd className="text-right font-medium text-ink">
                      {formatHotelDateTime(booking.confirmedAt, timeZone)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <dt>
                    Demo deposit paid ({formatPercent(booking.depositRatePercent)})
                  </dt>
                  <dd className="text-right font-medium text-ink">
                    {formatEgpFromMinor(booking.depositDueMinor)}
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-ink/10 pt-3">
                  <dt>Total stay</dt>
                  <dd className="text-right font-medium text-ink">
                    {formatEgpFromMinor(booking.totalMinor)}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 border-t border-ink/10 pt-4">
                <h3 className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink/70">
                  Good to know
                </h3>
                <ul className="mt-3 space-y-2 font-serif text-[0.98rem] leading-[1.7] text-ink/75">
                  <li>
                    Payment in this demo is simulated through the booking
                    kernel&apos;s demo provider; no real card was charged.
                  </li>
                  <li>
                    Keep your reference and the email used to book. They are
                    the only details needed to reopen this reservation.
                  </li>
                  <li>
                    Cancellation requests are reviewed by the front desk and do
                    not cancel the reservation immediately.
                  </li>
                </ul>
              </div>

              <div className="mt-5 flex flex-wrap gap-4 border-t border-ink/10 pt-5">
                <Link
                  href="/rooms"
                  className={buttonVariants({ variant: "primary", size: "md" })}
                >
                  Browse all rooms
                </Link>
                <Link
                  href="/lookup"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  Look up another booking
                </Link>
              </div>
            </section>

            <BookingCancellationSection booking={booking} timeZone={timeZone} />
          </div>

          <aside className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <BookingSummaryCard
                booking={booking}
                showGuestDetails
                priceNote="Locked price snapshot from your confirmed reservation. Demo payment only — no real card was charged."
              />
            </div>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}
