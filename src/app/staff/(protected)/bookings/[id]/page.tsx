import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancellationReviewForm } from "@/components/staff/cancellation-review-form";
import { ModifyReservationForm } from "@/components/staff/phone-booking-form";
import {
  DirectCancelForm,
  ReservationTransitionActions,
} from "@/components/staff/reservation-actions";
import { StaffNotice } from "@/components/staff/staff-notice";
import { Badge } from "@/components/ui/badge";
import { formatEgpFromMinor } from "@/lib/money";
import { requireStaff } from "@/lib/staff-session";
import {
  loadBookableInventory,
  loadReservationDetail,
} from "@/modules/reception/queries";
import {
  auditActionLabel,
  cancellationStatusLabel,
  cancellationStatusTone,
  paymentStatusLabel,
  paymentStatusTone,
  refundDecisionLabel,
  reservationStatusLabel,
  reservationStatusTone,
  sourceLabel,
  staffNoticeMessage,
} from "@/modules/staff/presentation";
import { formatStayDate, formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Reservation detail",
};

export const dynamic = "force-dynamic";

function when(value: Date | null): string {
  if (!value) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value);
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink/8 py-2.5 last:border-b-0">
      <dt className="font-sans text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
        {label}
      </dt>
      <dd className="font-sans text-[0.82rem] text-ink">{children}</dd>
    </div>
  );
}

export default async function StaffReservationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  await requireStaff();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [detail, inventory] = await Promise.all([
    loadReservationDetail(id),
    loadBookableInventory(),
  ]);
  if (!detail) {
    notFound();
  }

  const { reservation, nights, payments, cancellations, audit } = detail;
  const noticeCode = typeof query.notice === "string" ? query.notice : null;
  const notice = staffNoticeMessage(noticeCode);
  const canModify = reservation.status === "pending_payment" || reservation.status === "confirmed";
  const hasSubmittedRequest = cancellations.some((request) => request.status === "submitted");
  const paidMinor = payments
    .filter((payment) => payment.status === "succeeded")
    .reduce((sum, payment) => sum + payment.amountMinor, 0);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      <Link
        href="/staff/bookings"
        className="font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-deep-sea transition-colors hover:text-terracotta"
      >
        ← All reservations
      </Link>

      {notice ? <StaffNotice className="mt-5" message={notice} /> : null}

      <div className="mt-6 flex flex-wrap items-start justify-between gap-x-8 gap-y-4 border-b border-ink/10 pb-7">
        <div>
          <p className="eyebrow text-terracotta">Reservation · {reservation.reference}</p>
          <h1 className="mt-3 font-display text-[clamp(2.2rem,4.2vw,3.4rem)] leading-[1.04] font-[340] tracking-[-0.03em]">
            {reservation.guestName}
          </h1>
          <p className="mt-2 font-sans text-[0.82rem] text-ink/60">
            {reservation.roomLabel} · {reservation.roomTypeName} ·{" "}
            {formatStayRange(reservation.checkInDate, reservation.checkOutDate)} · {reservation.guestCount}{" "}
            guest{reservation.guestCount === 1 ? "" : "s"}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone={reservationStatusTone(reservation.status)}>
              {reservationStatusLabel(reservation.status)}
            </Badge>
            <Badge tone="brass">{sourceLabel(reservation.source)}</Badge>
            {reservation.offerName ? <Badge tone="sage">{reservation.offerName}</Badge> : null}
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="font-sans text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-ink/50">
            Total stay
          </p>
          <p className="mt-1 font-display text-[2.1rem] leading-none font-[380] text-deep-sea">
            {formatEgpFromMinor(reservation.totalMinor)}
          </p>
          <p className="mt-2 font-sans text-[0.72rem] text-ink/55">
            Deposit due online: {formatEgpFromMinor(reservation.depositDueMinor)}
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
            <h2 className="font-display text-[1.5rem] leading-tight font-[380]">Guest & stay</h2>
            <dl className="mt-3">
              <DetailRow label="Phone">{reservation.guestPhone}</DetailRow>
              <DetailRow label="Email">{reservation.guestEmail || "—"}</DetailRow>
              <DetailRow label="Check-in">{formatStayDate(reservation.checkInDate)}</DetailRow>
              <DetailRow label="Check-out">{formatStayDate(reservation.checkOutDate)}</DetailRow>
              <DetailRow label="Special requests">{reservation.specialRequests || "—"}</DetailRow>
              <DetailRow label="Created">{when(reservation.createdAt)}</DetailRow>
              <DetailRow label="Confirmed">{when(reservation.confirmedAt)}</DetailRow>
              {reservation.holdExpiresAt ? (
                <DetailRow label="Hold expires">{when(reservation.holdExpiresAt)}</DetailRow>
              ) : null}
              <DetailRow label="Checked in">{when(reservation.checkedInAt)}</DetailRow>
              <DetailRow label="Checked out">{when(reservation.checkedOutAt)}</DetailRow>
              <DetailRow label="Cancelled">{when(reservation.cancelledAt)}</DetailRow>
            </dl>
          </section>

          <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
            <h2 className="font-display text-[1.5rem] leading-tight font-[380]">
              Night-by-night snapshot
            </h2>
            <p className="mt-1 font-serif text-[0.92rem] text-ink/60">
              Stored rates are preserved even if base rates, rules or offers change later.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left font-sans text-[0.78rem]">
                <thead>
                  <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                    <th scope="col" className="py-2 pr-3 font-semibold">Night</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Source rate</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Rate / offer</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Base</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Discount</th>
                    <th scope="col" className="py-2 text-right font-semibold">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {nights.map((night) => (
                    <tr key={night.stayDate}>
                      <td className="py-2.5 pr-3">{night.stayDate}</td>
                      <td className="py-2.5 pr-3 text-ink/70">{night.rateLabel ?? "Base matrix"}</td>
                      <td className="py-2.5 pr-3 text-ink/70">{night.offerName ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatEgpFromMinor(night.baseRateMinor)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {night.discountMinor > 0 ? `−${formatEgpFromMinor(night.discountMinor)}` : "—"}
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums">
                        {formatEgpFromMinor(night.netRateMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="mt-4 border-t border-ink/10 pt-3">
              <DetailRow label="Subtotal">{formatEgpFromMinor(reservation.subtotalMinor)}</DetailRow>
              <DetailRow label="Discount">{formatEgpFromMinor(reservation.discountMinor)}</DetailRow>
              <DetailRow label="Fees">{formatEgpFromMinor(reservation.feesMinor)}</DetailRow>
              <DetailRow label="Total">{formatEgpFromMinor(reservation.totalMinor)}</DetailRow>
            </dl>
          </section>

          <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
            <h2 className="font-display text-[1.5rem] leading-tight font-[380]">Payments</h2>
            {payments.length === 0 ? (
              <p className="mt-2 font-serif text-[0.94rem] text-ink/60">
                No online payment attempts for this reservation.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[500px] border-collapse text-left font-sans text-[0.78rem]">
                  <thead>
                    <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                      <th className="py-2 pr-3 font-semibold">Provider</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 pr-3 text-right font-semibold">Amount</th>
                      <th className="py-2 pr-3 font-semibold">Created</th>
                      <th className="py-2 font-semibold">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/10">
                    {payments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="py-2.5 pr-3">{payment.provider}</td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={paymentStatusTone(payment.status)}>
                            {paymentStatusLabel(payment.status)}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">
                          {formatEgpFromMinor(payment.amountMinor)}
                        </td>
                        <td className="py-2.5 pr-3 text-ink/60">{when(payment.createdAt)}</td>
                        <td className="py-2.5 text-ink/60">{payment.failureReason ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 font-sans text-[0.7rem] leading-relaxed text-ink/55">
              Refunds are recorded as decisions only; payment rows are never altered by cancellation.
            </p>
          </section>

          <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
            <h2 className="font-display text-[1.5rem] leading-tight font-[380]">
              Cancellations & decisions
            </h2>
            {cancellations.length === 0 ? (
              <p className="mt-2 font-serif text-[0.94rem] text-ink/60">No cancellation records.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {cancellations.map((request) => (
                  <li key={request.id} className="border-t border-ink/10 pt-4 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone={cancellationStatusTone(request.status)}>
                        {cancellationStatusLabel(request.status)}
                      </Badge>
                      <span className="font-sans text-[0.68rem] text-ink/50">
                        {request.initiatedBy === "guest" ? "Guest request" : "Staff direct"} ·{" "}
                        {when(request.createdAt)}
                      </span>
                    </div>
                    {request.guestReason ? (
                      <p className="mt-2 font-serif text-[0.94rem] text-ink/75">
                        Guest: {request.guestReason}
                      </p>
                    ) : null}
                    {request.staffReason ? (
                      <p className="mt-1.5 font-serif text-[0.94rem] text-ink/75">
                        Staff ({request.reviewedByName ?? "—"}): {request.staffReason}
                      </p>
                    ) : null}
                    {request.refundDecision ? (
                      <p className="mt-2 font-sans text-[0.74rem] text-ink/65">
                        Refund: {refundDecisionLabel(request.refundDecision)}
                        {request.refundAmountMinor !== null
                          ? ` · ${formatEgpFromMinor(request.refundAmountMinor)}`
                          : ""}{" "}
                        · {request.refundStatus === "recorded_not_processed" ? "Recorded, not processed" : request.refundStatus}
                      </p>
                    ) : null}
                    {request.status === "submitted" ? (
                      <CancellationReviewForm requestId={request.id} paidMinor={paidMinor} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-ink/10 bg-paper p-5 sm:p-6">
            <h2 className="font-display text-[1.5rem] leading-tight font-[380]">
              Audit history & attribution
            </h2>
            {audit.length === 0 ? (
              <p className="mt-2 font-serif text-[0.94rem] text-ink/60">No audit entries recorded.</p>
            ) : (
              <ol className="mt-4 space-y-4">
                {audit.map((entry) => (
                  <li key={entry.id} className="border-l-2 border-brass/50 pl-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="font-sans text-[0.78rem] font-semibold text-ink">
                        {auditActionLabel(entry.action)}
                      </p>
                      <time className="font-sans text-[0.66rem] text-ink/45">{when(entry.createdAt)}</time>
                    </div>
                    <p className="mt-1 font-sans text-[0.7rem] text-ink/55">
                      {entry.actorType === "staff"
                        ? `Staff: ${entry.actorName ?? "Unknown"}${entry.actorEmail ? ` (${entry.actorEmail})` : ""}`
                        : entry.actorType === "guest"
                          ? "Guest"
                          : "System"}
                    </p>
                    {entry.summary ? (
                      <p className="mt-1 font-serif text-[0.92rem] leading-relaxed text-ink/70">
                        {entry.summary}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-5 lg:col-span-4">
          <ReservationTransitionActions reservationId={reservation.id} status={reservation.status} />

          {canModify && !hasSubmittedRequest ? (
            <ModifyReservationForm
              reservationId={reservation.id}
              inventory={inventory}
              defaults={{
                roomTypeId: reservation.roomTypeId,
                roomId: reservation.roomId,
                checkInDate: reservation.checkInDate,
                checkOutDate: reservation.checkOutDate,
                guestCount: reservation.guestCount,
                guestName: reservation.guestName,
                guestEmail: reservation.guestEmail,
                guestPhone: reservation.guestPhone,
                specialRequests: reservation.specialRequests ?? "",
              }}
            />
          ) : null}

          {hasSubmittedRequest ? (
            <StaffNotice
              tone="info"
              message="A guest cancellation request is pending. Review it in the cancellation queue before modifying or cancelling this reservation."
            />
          ) : null}

          <DirectCancelForm
            reservationId={reservation.id}
            totalMinor={reservation.totalMinor}
            disabled={!canModify || hasSubmittedRequest}
          />

          {!canModify ? (
            <p className="rounded-xl border border-ink/10 bg-paper px-4 py-3 font-sans text-[0.74rem] leading-relaxed text-ink/60">
              Checked-in, checked-out, cancelled and expired reservations are read-only in the
              front desk workspace.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
