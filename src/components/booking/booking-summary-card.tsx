import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { GuestBookingView } from "@/modules/booking/guest-flow";
import {
  bookingStatusLabel,
  bookingStatusTone,
} from "@/modules/booking/guest-flow-shared";
import { formatGuests, formatNights, formatStayRange } from "@/modules/storefront/format";
import { ReservationPriceBreakdown } from "./reservation-price-breakdown";

/**
 * Booking summary used on checkout, confirmation and lookup-verified views.
 * It renders the immutable reservation snapshot and never re-quotes the stay.
 */
export function BookingSummaryCard({
  booking,
  showGuestDetails = false,
  priceNote,
  className,
  children,
}: {
  booking: GuestBookingView;
  showGuestDetails?: boolean;
  priceNote?: string;
  className?: string;
  children?: ReactNode;
}) {
  const showRoomLabel =
    booking.status === "confirmed" ||
    booking.status === "checked_in" ||
    booking.status === "checked_out";

  return (
    <section
      aria-label="Booking summary"
      className={cn(
        "rounded-2xl border border-ink/10 bg-paper p-5 shadow-[0_24px_60px_-50px_rgba(31,42,42,0.55)] sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow text-terracotta">Your stay</p>
          <h2 className="mt-3 font-display text-[1.7rem] leading-tight font-[350] tracking-[-0.02em]">
            {booking.roomTypeName}
          </h2>
          {showRoomLabel ? (
            <p className="mt-1 font-sans text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-ink/65">
              Room {booking.roomLabel}
            </p>
          ) : null}
        </div>
        <Badge tone={bookingStatusTone(booking.status)}>
          {bookingStatusLabel(booking.status)}
        </Badge>
      </div>

      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-ink/70">
        <span>{formatStayRange(booking.checkInDate, booking.checkOutDate)}</span>
        <span aria-hidden="true">·</span>
        <span>{formatNights(booking.nights.length)}</span>
        <span aria-hidden="true">·</span>
        <span>{formatGuests(booking.guestCount)}</span>
      </p>

      {showGuestDetails ? (
        <dl className="mt-5 grid gap-2 border-t border-ink/10 pt-4 font-sans text-[0.8125rem] text-ink/75">
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <dt>Lead guest</dt>
            <dd className="text-right font-medium text-ink">{booking.guestName}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <dt>Email</dt>
            <dd className="break-all text-right font-medium text-ink">{booking.guestEmail}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <dt>Phone</dt>
            <dd className="text-right font-medium text-ink">{booking.guestPhone}</dd>
          </div>
          {booking.specialRequests ? (
            <div className="mt-1 border-t border-ink/10 pt-3">
              <dt>Special requests</dt>
              <dd className="mt-1 font-serif text-[0.95rem] leading-relaxed text-ink/75">
                {booking.specialRequests}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <div className="mt-5 border-t border-ink/10 pt-4">
        <ReservationPriceBreakdown
          nights={booking.nights}
          subtotalMinor={booking.subtotalMinor}
          discountMinor={booking.discountMinor}
          feesMinor={booking.feesMinor}
          totalMinor={booking.totalMinor}
          depositRatePercent={booking.depositRatePercent}
          depositDueMinor={booking.depositDueMinor}
          offerName={booking.offerName}
          note={priceNote}
        />
      </div>

      {children ? <div className="mt-5 border-t border-ink/10 pt-4">{children}</div> : null}
    </section>
  );
}
