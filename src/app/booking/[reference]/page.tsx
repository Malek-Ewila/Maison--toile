import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookingAccessGate } from "@/components/booking/booking-access-gate";
import { BookingCancellationSection } from "@/components/booking/booking-cancellation-section";
import { BookingSummaryCard } from "@/components/booking/booking-summary-card";
import { CopyReferenceButton } from "@/components/booking/copy-reference-button";
import { DemoCheckoutForm } from "@/components/booking/demo-checkout-form";
import { HoldCountdown } from "@/components/booking/hold-countdown";
import { SiteShell } from "@/components/storefront/site-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { readGuestAccessGrant } from "@/lib/guest-access";
import { formatEgpFromMinor } from "@/lib/money";
import { loadGuestBookingView } from "@/modules/booking/guest-flow";
import {
  bookingStatusLabel,
  bookingStatusTone,
  paymentStatusLabel,
} from "@/modules/booking/guest-flow-shared";
import { isGuestGrantForBooking } from "@/modules/guest-access/token";
import {
  formatHotelDateTime,
  formatPercent,
  timeZoneCityLabel,
} from "@/modules/storefront/format";
import { roomDetailHref } from "@/modules/storefront/search";
import { getBookingSettings } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

type BookingPageProps = {
  params: Promise<{ reference: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Your booking",
    description:
      "View your Maison Étoile reservation, complete the demo deposit while your hold is active, or submit a cancellation request.",
    robots: { index: false, follow: false },
  };
}

function bookingPath(reference: string): string {
  return `/booking/${encodeURIComponent(reference)}`;
}

export default async function BookingPage({ params }: BookingPageProps) {
  const { reference } = await params;
  const now = new Date();

  const [grant, booking] = await Promise.all([
    readGuestAccessGrant({ now }),
    loadGuestBookingView(reference, { now }),
  ]);

  if (!booking || !isGuestGrantForBooking(grant, booking)) {
    return <BookingAccessGate reference={reference} />;
  }

  if (booking.status === "confirmed") {
    redirect(`${bookingPath(booking.reference)}/confirmation`);
  }

  const settings = await getBookingSettings(db);
  const timeZone = settings.hotelTimezone;
  const cityLabel = timeZoneCityLabel(timeZone);
  const holdDeadlineLabel = booking.holdExpiresAt
    ? `${formatHotelDateTime(booking.holdExpiresAt, timeZone)} (${cityLabel})`
    : null;

  const isPending = booking.status === "pending_payment";
  const pendingPayment = booking.latestPayment;
  const remainingBalanceMinor = Math.max(
    0,
    booking.totalMinor - booking.depositDueMinor,
  );

  const roomHref = roomDetailHref(booking.roomTypeSlug, {
    checkInDate: booking.checkInDate,
    checkOutDate: booking.checkOutDate,
    guestCount: booking.guestCount,
  });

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
              Booking {booking.reference}
            </li>
          </ol>
        </nav>
      </div>

      <header className="mx-auto max-w-7xl px-6 pb-10 pt-8 lg:px-10 lg:pb-12">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow text-terracotta">
              {isPending ? "Demo checkout" : "Your reservation"}
            </p>
            <h1 className="mt-5 font-display text-[clamp(2.8rem,5.2vw,4.4rem)] leading-[0.99] font-[340] tracking-[-0.035em]">
              {isPending
                ? "Your room is held."
                : booking.status === "expired"
                  ? "This hold has ended."
                  : booking.status === "cancelled"
                    ? "This reservation is cancelled."
                    : booking.status === "checked_in"
                      ? "Your stay is under way."
                      : booking.status === "checked_out"
                        ? "Thank you for staying."
                        : "Your booking."}
            </h1>
            <p className="mt-6 max-w-2xl font-serif text-[1.08rem] leading-[1.78] text-ink/75">
              {isPending
                ? "Finish the demo deposit before the countdown ends to confirm your room. The price below is the snapshot taken when your hold was created."
                : booking.status === "expired"
                  ? "The hold ran out before payment settled, so the room was released and no payment was taken. Start again to check live availability for these dates."
                  : booking.status === "cancelled"
                    ? "This reservation is cancelled and its room-nights are no longer held. Any cancellation request or refund decision is shown below."
                    : booking.status === "checked_in"
                      ? "Welcome. This is your booking summary; the front desk has your stay in hand."
                      : booking.status === "checked_out"
                        ? "We hope the courtyard light stayed with you. This summary remains available for your records."
                        : "The details of your stay are shown below."}
            </p>
          </div>

          <div className="lg:col-span-4 lg:pb-1">
            <div className="rounded-2xl border border-brass/35 bg-paper-deep/55 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow text-terracotta">Reference</p>
                <Badge tone={bookingStatusTone(booking.status)}>
                  {bookingStatusLabel(booking.status)}
                </Badge>
              </div>
              <p className="mt-3 font-sans text-[1.05rem] font-medium tracking-[0.08em] text-ink">
                {booking.reference}
              </p>
              <div className="mt-3">
                <CopyReferenceButton reference={booking.reference} />
              </div>
              <p className="mt-3 font-sans text-[0.7rem] leading-relaxed text-ink/65">
                Keep this reference and the email used to book. Both are needed
                to find this booking again.
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 pb-20 lg:px-10 lg:pb-28">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-6 lg:col-span-7">
            {isPending ? (
              <>
                {booking.holdExpiresAt ? (
                  <HoldCountdown
                    holdExpiresAt={booking.holdExpiresAt.toISOString()}
                    serverNow={now.toISOString()}
                    deadlineLabel={holdDeadlineLabel ?? undefined}
                  />
                ) : null}

                <DemoCheckoutForm
                  reference={booking.reference}
                  depositDueMinor={booking.depositDueMinor}
                  totalMinor={booking.totalMinor}
                  initialAttemptToken={randomUUID()}
                />

                {pendingPayment ? (
                  <div className="rounded-2xl border border-ink/10 bg-paper-deep/40 px-4 py-3 font-sans text-[0.75rem] leading-relaxed text-ink/70">
                    Last demo payment attempt:{" "}
                    <span className="font-medium text-ink">
                      {paymentStatusLabel(pendingPayment.status)}
                    </span>
                    {pendingPayment.failureReason
                      ? ` — ${pendingPayment.failureReason}`
                      : ""}{" "}
                    (recorded{" "}
                    {formatHotelDateTime(pendingPayment.createdAt, timeZone)}).
                    A new attempt only confirms the reservation if the kernel
                    settles it successfully before the hold ends.
                  </div>
                ) : null}

                <div className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6">
                  <dl className="grid gap-3 font-sans text-[0.8125rem] text-ink/80">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <dt>Deposit due now ({formatPercent(booking.depositRatePercent)})</dt>
                      <dd className="font-medium text-ink">
                        {formatEgpFromMinor(booking.depositDueMinor)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <dt>Balance after deposit</dt>
                      <dd className="font-medium text-ink">
                        {formatEgpFromMinor(remainingBalanceMinor)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-ink/10 pt-3">
                      <dt>Total stay</dt>
                      <dd className="font-medium text-ink">
                        {formatEgpFromMinor(booking.totalMinor)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 font-sans text-[0.72rem] leading-relaxed text-ink/65">
                    No real card details are collected and no real payment is
                    taken. The countdown is fixed to the original hold deadline
                    and never extends when you refresh or retry.
                  </p>
                </div>
              </>
            ) : (
              <section className="rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6">
                <p className="eyebrow text-terracotta">Next steps</p>
                {booking.status === "expired" ? (
                  <>
                    <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
                      Check availability again.
                    </h2>
                    <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
                      Room-nights held by this booking were released when the
                      countdown ended. Search the same dates to see if a room is
                      still free, or choose another stay.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-4">
                      <Link
                        href={roomHref}
                        className={buttonVariants({ variant: "primary", size: "md" })}
                      >
                        Check these dates
                      </Link>
                      <Link
                        href="/rooms"
                        className={buttonVariants({ variant: "secondary", size: "md" })}
                      >
                        Browse all rooms
                      </Link>
                    </div>
                  </>
                ) : booking.status === "cancelled" ? (
                  <>
                    <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
                      Planning another stay?
                    </h2>
                    <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
                      This booking can no longer be paid or changed online. The
                      front desk can help with any question about the
                      cancellation or a recorded refund decision.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-4">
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
                  </>
                ) : (
                  <>
                    <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
                      Your stay is recorded.
                    </h2>
                    <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
                      Keep your reference and the email used to book so you can
                      look up the reservation at any time.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-4">
                      <Link
                        href="/lookup"
                        className={buttonVariants({ variant: "secondary", size: "md" })}
                      >
                        Look up another booking
                      </Link>
                    </div>
                  </>
                )}
              </section>
            )}

            <BookingCancellationSection booking={booking} timeZone={timeZone} />
          </div>

          <aside className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <BookingSummaryCard
                booking={booking}
                showGuestDetails
                priceNote="Price snapshot from when your hold was created. Demo payments only — no real card is charged."
              />
            </div>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}
