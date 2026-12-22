import { Badge } from "@/components/ui/badge";
import { formatEgpFromMinor } from "@/lib/money";
import type { GuestBookingView } from "@/modules/booking/guest-flow";
import { formatHotelDateTime } from "@/modules/storefront/format";
import { CancellationRequestForm } from "./cancellation-request-form";

function refundDecisionLabel(decision: string | null, amountMinor: number | null): string {
  if (!decision || decision === "none") {
    return "No refund recorded";
  }
  const label = decision === "full" ? "Full refund" : "Partial refund";
  return amountMinor !== null
    ? `${label} of ${formatEgpFromMinor(amountMinor)} recorded (not processed)`
    : `${label} recorded (not processed)`;
}

/**
 * Guest cancellation-request surface.
 *
 * The kernel only records a request; it never cancels the reservation,
 * releases occupancy or processes a refund automatically. This section
 * mirrors that language, prevents a second request while one is pending, and
 * shows the reviewed decision when the front desk has responded.
 */
export function BookingCancellationSection({
  booking,
  timeZone,
}: {
  booking: GuestBookingView;
  timeZone: string;
}) {
  const latest = booking.latestCancellation;
  const hasPendingRequest =
    booking.hasSubmittedCancellation || latest?.status === "submitted";
  const canRequest =
    booking.status === "pending_payment" || booking.status === "confirmed";

  if (!canRequest && !latest) {
    return null;
  }

  return (
    <section aria-label="Cancellation request" className="space-y-5">
      {latest?.status === "submitted" ? (
        <div className="rounded-2xl border border-brass/35 bg-brass/10 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow text-terracotta">Cancellation request</p>
            <Badge tone="brass">Awaiting review</Badge>
          </div>
          <h2 className="mt-3 font-display text-[1.6rem] leading-tight font-[340] tracking-[-0.02em]">
            Your request has been received.
          </h2>
          <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/75">
            The front desk will review your request. Submitting it did not cancel
            your reservation, release your room-night hold or trigger a refund.
            {booking.status === "pending_payment"
              ? " Your hold continues to run to its countdown and can still expire."
              : " Your room remains reserved while the request is reviewed."}
          </p>
          <p className="mt-3 font-sans text-[0.72rem] leading-relaxed text-ink/65">
            Submitted {formatHotelDateTime(latest.createdAt, timeZone)}.
            {latest.guestReason ? ` Reason: “${latest.guestReason}”` : ""}
          </p>
        </div>
      ) : null}

      {latest?.status === "approved" ? (
        <div className="rounded-2xl border border-sage/40 bg-sage/10 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow text-terracotta">Cancellation request</p>
            <Badge tone="sage">Cancellation approved</Badge>
          </div>
          <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/80">
            The front desk approved your cancellation request. The reservation is
            cancelled and its room-nights were released.
          </p>
          <dl className="mt-4 space-y-2 border-t border-ink/10 pt-4 font-sans text-[0.78rem] text-ink/75">
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <dt>Reviewed</dt>
              <dd className="text-right font-medium text-ink">
                {latest.reviewedAt
                  ? formatHotelDateTime(latest.reviewedAt, timeZone)
                  : "—"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <dt>Refund</dt>
              <dd className="text-right font-medium text-ink">
                {refundDecisionLabel(latest.refundDecision, latest.refundAmountMinor)}
              </dd>
            </div>
            {latest.staffReason ? (
              <div className="border-t border-ink/10 pt-3">
                <dt>Note from the front desk</dt>
                <dd className="mt-1 font-serif text-[0.95rem] leading-relaxed text-ink/80">
                  {latest.staffReason}
                </dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-3 font-sans text-[0.7rem] leading-relaxed text-ink/65">
            Refund decisions are recorded for the house&apos;s records only. No
            automatic refund is processed in this demo.
          </p>
        </div>
      ) : null}

      {latest?.status === "declined" ? (
        <div className="rounded-2xl border border-ink/15 bg-paper p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow text-terracotta">Cancellation request</p>
            <Badge tone="sea">Not approved</Badge>
          </div>
          <p className="mt-3 font-serif text-[1rem] leading-[1.7] text-ink/80">
            The front desk did not approve your previous cancellation request.
            Your reservation and room-night hold were kept as they were.
          </p>
          {latest.staffReason ? (
            <p className="mt-3 border-t border-ink/10 pt-3 font-sans text-[0.78rem] leading-relaxed text-ink/75">
              Note from the front desk: {latest.staffReason}
            </p>
          ) : null}
          {latest.reviewedAt ? (
            <p className="mt-2 font-sans text-[0.7rem] text-ink/60">
              Reviewed {formatHotelDateTime(latest.reviewedAt, timeZone)}.
            </p>
          ) : null}
        </div>
      ) : null}

      {canRequest && !hasPendingRequest ? (
        <>
          <CancellationRequestForm reference={booking.reference} />
          <p className="font-sans text-[0.72rem] leading-relaxed text-ink/60">
            {booking.cancellationPolicyText}
          </p>
        </>
      ) : null}
    </section>
  );
}
