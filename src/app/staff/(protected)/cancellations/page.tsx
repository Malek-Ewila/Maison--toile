import type { Metadata } from "next";
import Link from "next/link";
import { CancellationReviewForm } from "@/components/staff/cancellation-review-form";
import { StaffNotice } from "@/components/staff/staff-notice";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatEgpFromMinor } from "@/lib/money";
import { requireStaff } from "@/lib/staff-session";
import { listCancellationQueue } from "@/modules/reception/queries";
import {
  cancellationStatusLabel,
  cancellationStatusTone,
  refundDecisionLabel,
  staffNoticeMessage,
} from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Cancellation queue",
  description: "Review guest cancellation requests and recorded refund decisions.",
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

export default async function StaffCancellationsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  await requireStaff();
  const [params, queue] = await Promise.all([searchParams, listCancellationQueue()]);
  const noticeCode = typeof params.notice === "string" ? params.notice : null;
  const notice = staffNoticeMessage(noticeCode);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <p className="eyebrow text-terracotta">Reception · Cancellation queue</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,4.5vw,3.6rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Requests &{" "}
            <span className="script-accent inline-block pb-2 text-[1.02em] leading-[0.82] font-normal text-terracotta">
              decisions.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl font-serif text-[1.04rem] leading-[1.72] text-ink/70">
            Guest requests never change the reservation until reviewed. Approval releases room
            nights; declining leaves everything intact. Refunds are recorded only.
          </p>
        </div>
        <Link href="/staff/bookings" className={buttonVariants({ variant: "secondary", size: "md" })}>
          Find a reservation
        </Link>
      </div>

      <section aria-labelledby="pending-heading" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
          <div>
            <p className="eyebrow text-terracotta">Awaiting review</p>
            <h2 id="pending-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
              Pending requests{" "}
              <span className="font-sans text-[0.8rem] font-medium tracking-normal text-ink/45">
                ({queue.submitted.length})
              </span>
            </h2>
          </div>
        </div>

        {queue.submitted.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-ink/20 px-6 py-10 text-center">
            <p className="font-display text-[1.3rem] font-[380]">The queue is clear.</p>
            <p className="mt-2 font-serif text-[0.94rem] text-ink/60">
              No guest cancellation requests are waiting for a decision.
            </p>
          </div>
        ) : (
          <ul className="mt-5 grid gap-5 lg:grid-cols-2">
            {queue.submitted.map((item) => (
              <li
                key={item.requestId}
                className="rounded-t-[2.5rem] rounded-b-2xl border border-ink/10 bg-paper p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link
                      href={`/staff/bookings/${item.reservationId}`}
                      className="font-display text-[1.45rem] leading-tight font-[400] underline-offset-4 hover:text-terracotta hover:underline"
                    >
                      {item.guestName}
                    </Link>
                    <p className="mt-1 font-sans text-[0.72rem] text-ink/55">
                      {item.reference} · Room {item.roomLabel} · {item.roomTypeName}
                    </p>
                  </div>
                  <Badge tone="brass">{cancellationStatusLabel(item.status)}</Badge>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-ink/10 py-3 font-sans text-[0.76rem]">
                  <div>
                    <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
                      Stay
                    </dt>
                    <dd className="mt-1 text-ink/75">
                      {formatStayRange(item.checkInDate, item.checkOutDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
                      Total / paid
                    </dt>
                    <dd className="mt-1 text-ink/75">
                      {formatEgpFromMinor(item.totalMinor)} / {formatEgpFromMinor(item.paidMinor)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
                      Contact
                    </dt>
                    <dd className="mt-1 text-ink/75">
                      {item.guestPhone}
                      {item.guestEmail ? ` · ${item.guestEmail}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
                      Requested
                    </dt>
                    <dd className="mt-1 text-ink/75">{when(item.createdAt)}</dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <p className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/50">
                    Guest reason
                  </p>
                  <p className="mt-1.5 font-serif text-[0.96rem] leading-relaxed text-ink/80">
                    {item.guestReason ?? "No reason provided."}
                  </p>
                </div>

                <CancellationReviewForm requestId={item.requestId} paidMinor={item.paidMinor} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="reviewed-heading" className="mt-14">
        <div className="border-b border-ink/10 pb-4">
          <p className="eyebrow text-terracotta">Recent decisions</p>
          <h2 id="reviewed-heading" className="mt-2 font-display text-[1.8rem] leading-none font-[360]">
            Reviewed{" "}
            <span className="font-sans text-[0.8rem] font-medium tracking-normal text-ink/45">
              ({queue.reviewed.length})
            </span>
          </h2>
        </div>
        {queue.reviewed.length === 0 ? (
          <p className="mt-5 font-serif text-[0.96rem] text-ink/60">No reviewed requests yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
            <table className="w-full min-w-[840px] border-collapse text-left font-sans text-[0.78rem]">
              <thead>
                <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                  <th scope="col" className="px-4 py-3 font-semibold">Guest / reference</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Reviewed by</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Refund decision</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10">
                {queue.reviewed.map((item) => (
                  <tr key={item.requestId} className="align-top">
                    <td className="px-4 py-3">
                      <Link
                        href={`/staff/bookings/${item.reservationId}`}
                        className="font-medium text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
                      >
                        {item.guestName}
                      </Link>
                      <span className="mt-0.5 block text-[0.66rem] text-ink/50">
                        {item.reference} · {item.initiatedBy === "guest" ? "Guest request" : "Staff direct"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={cancellationStatusTone(item.status)}>
                        {cancellationStatusLabel(item.status)}
                      </Badge>
                      <span className="mt-1 block text-[0.64rem] text-ink/45">{when(item.reviewedAt)}</span>
                    </td>
                    <td className="px-4 py-3 text-ink/70">{item.reviewedByName ?? "—"}</td>
                    <td className="px-4 py-3 text-ink/70">
                      {refundDecisionLabel(item.refundDecision)}
                      {item.refundAmountMinor !== null && item.refundAmountMinor > 0 ? (
                        <span className="block text-[0.66rem] text-ink/50">
                          {formatEgpFromMinor(item.refundAmountMinor)} · recorded only
                        </span>
                      ) : null}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-ink/70">
                      {item.staffReason ?? "—"}
                      {item.guestReason ? (
                        <span className="mt-1 block text-[0.66rem] text-ink/45">
                          Guest: {item.guestReason}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
