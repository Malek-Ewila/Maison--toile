import type { Metadata } from "next";
import Link from "next/link";
import { StaffNotice } from "@/components/staff/staff-notice";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatEgpFromMinor } from "@/lib/money";
import { canAccessAdministration, staffRoleLabels } from "@/lib/roles";
import { requireStaff } from "@/lib/staff-session";
import { loadReceptionToday } from "@/modules/reception/queries";
import {
  reservationStatusLabel,
  reservationStatusTone,
  sourceLabel,
  staffNoticeMessage,
} from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Front desk",
  description: "Maison Étoile reception workspace: arrivals, departures, in-house and cancellations.",
};

export const dynamic = "force-dynamic";

function SectionHeading({
  eyebrow,
  title,
  count,
  href,
  linkLabel,
}: {
  eyebrow: string;
  title: string;
  count: number;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
      <div>
        <p className="eyebrow text-terracotta">{eyebrow}</p>
        <h2 className="mt-2 font-display text-[1.75rem] leading-none font-[360] tracking-[-0.02em]">
          {title}{" "}
          <span className="font-sans text-[0.8rem] font-medium tracking-normal text-ink/45">
            ({count})
          </span>
        </h2>
      </div>
      {href && linkLabel ? (
        <Link
          href={href}
          className="font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-deep-sea underline-offset-4 transition-colors hover:text-terracotta hover:underline"
        >
          {linkLabel} →
        </Link>
      ) : null}
    </div>
  );
}

export default async function StaffHomePage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[]; forbidden?: string | string[] }>;
}) {
  const [{ user }, params, dashboard] = await Promise.all([
    requireStaff(),
    searchParams,
    loadReceptionToday(),
  ]);
  const isAdmin = canAccessAdministration(user.role);
  const noticeCode = typeof params.notice === "string" ? params.notice : null;
  const notice = staffNoticeMessage(noticeCode);
  const forbiddenAdmin = params.forbidden === "admin";
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      {forbiddenAdmin ? (
        <StaffNotice
          className="mb-6"
          tone="error"
          message={`Administrator access is required for that page. You are signed in as a ${staffRoleLabels[user.role].toLowerCase()}.`}
        />
      ) : null}
      {notice ? <StaffNotice className="mb-6" message={notice} /> : null}

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
        <div>
          <p className="eyebrow text-terracotta">Reception · {dashboard.today}</p>
          <h1 className="mt-4 font-display text-[clamp(2.5rem,5vw,4rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Good day,{" "}
            <span className="script-accent inline-block pb-2 text-[1.05em] leading-[0.82] font-normal text-terracotta">
              {firstName}.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl font-serif text-[1.06rem] leading-[1.72] text-ink/70">
            Today at Maison Étoile, {dashboard.today} ({dashboard.timezone}). Hold times are
            enforced automatically before any desk action.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/staff/bookings/new" className={buttonVariants({ size: "md" })}>
            New phone booking
          </Link>
          <Link href="/staff/calendar" className={buttonVariants({ variant: "secondary", size: "md" })}>
            Room rack
          </Link>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 border-y border-ink/10 py-4 font-sans text-[0.7rem] uppercase tracking-[0.16em] text-ink/55">
        <span>
          <strong className="text-ink">{dashboard.arrivals.length}</strong> arrivals
        </span>
        <span>
          <strong className="text-ink">{dashboard.departures.length}</strong> departures
        </span>
        <span>
          <strong className="text-ink">{dashboard.inHouse.length}</strong> in house
        </span>
        <span>
          <strong className="text-ink">{dashboard.pendingCancellations.length}</strong> cancellation
          requests
        </span>
        <Badge tone={isAdmin ? "terracotta" : "sea"}>{staffRoleLabels[user.role]}</Badge>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-12">
        <div className="space-y-12 lg:col-span-8">
          <section aria-labelledby="arrivals-heading">
            <div id="arrivals-heading">
              <SectionHeading
                eyebrow="Due today or overdue"
                title="Arrivals"
                count={dashboard.arrivals.length}
                href="/staff/bookings?status=confirmed"
                linkLabel="All confirmed"
              />
            </div>
            {dashboard.arrivals.length === 0 ? (
              <p className="mt-5 font-serif text-[0.98rem] text-ink/60">
                No confirmed guests are waiting to arrive.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-ink/10">
                {dashboard.arrivals.map((reservation) => (
                  <li key={reservation.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <Link
                        href={`/staff/bookings/${reservation.id}`}
                        className="font-display text-[1.2rem] leading-tight font-[400] text-ink underline-offset-4 hover:text-terracotta hover:underline"
                      >
                        {reservation.guestName}
                      </Link>
                      <p className="mt-1 font-sans text-[0.74rem] text-ink/60">
                        {reservation.reference} · {reservation.roomLabel} · {reservation.roomTypeName} ·{" "}
                        {reservation.guestCount} guest{reservation.guestCount === 1 ? "" : "s"}
                      </p>
                      <p className="mt-1 font-sans text-[0.74rem] text-ink/60">
                        {formatStayRange(reservation.checkInDate, reservation.checkOutDate)}
                        {reservation.checkInDate < dashboard.today ? (
                          <span className="ml-2 font-semibold text-terracotta">Overdue arrival</span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={reservationStatusTone(reservation.status)}>
                        {reservationStatusLabel(reservation.status)}
                      </Badge>
                      <Badge tone="brass">{sourceLabel(reservation.source)}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="departures-heading">
            <div id="departures-heading">
              <SectionHeading
                eyebrow="In-house due out"
                title="Departures"
                count={dashboard.departures.length}
              />
            </div>
            {dashboard.departures.length === 0 ? (
              <p className="mt-5 font-serif text-[0.98rem] text-ink/60">
                No checked-in guests are due to leave today.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-ink/10">
                {dashboard.departures.map((reservation) => (
                  <li key={reservation.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <Link
                        href={`/staff/bookings/${reservation.id}`}
                        className="font-display text-[1.2rem] leading-tight font-[400] underline-offset-4 hover:text-terracotta hover:underline"
                      >
                        {reservation.guestName}
                      </Link>
                      <p className="mt-1 font-sans text-[0.74rem] text-ink/60">
                        {reservation.reference} · Room {reservation.roomLabel} · out{" "}
                        {reservation.checkOutDate}
                      </p>
                    </div>
                    <Badge tone="sage">Checked in</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="in-house-heading">
            <div id="in-house-heading">
              <SectionHeading
                eyebrow="Currently staying"
                title="In-house"
                count={dashboard.inHouse.length}
                href="/staff/calendar"
                linkLabel="View room rack"
              />
            </div>
            {dashboard.inHouse.length === 0 ? (
              <p className="mt-5 font-serif text-[0.98rem] text-ink/60">No guests are currently in house.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left font-sans text-[0.8rem]">
                  <thead>
                    <tr className="border-b border-ink/15 text-[0.62rem] uppercase tracking-[0.16em] text-ink/55">
                      <th className="py-2 pr-4 font-semibold">Guest</th>
                      <th className="py-2 pr-4 font-semibold">Room</th>
                      <th className="py-2 pr-4 font-semibold">Stay</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/10">
                    {dashboard.inHouse.map((reservation) => (
                      <tr key={reservation.id}>
                        <td className="py-3 pr-4">
                          <Link
                            href={`/staff/bookings/${reservation.id}`}
                            className="font-medium underline-offset-4 hover:text-terracotta hover:underline"
                          >
                            {reservation.guestName}
                          </Link>
                          <span className="block text-[0.68rem] text-ink/50">{reservation.reference}</span>
                        </td>
                        <td className="py-3 pr-4">
                          {reservation.roomLabel}
                          <span className="block text-[0.68rem] text-ink/50">{reservation.roomTypeName}</span>
                        </td>
                        <td className="py-3 pr-4 text-ink/70">
                          {reservation.checkInDate} → {reservation.checkOutDate}
                        </td>
                        <td className="py-3 text-right tabular-nums text-ink/70">
                          {formatEgpFromMinor(reservation.totalMinor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:col-span-4">
          <section aria-labelledby="pending-cancellations-heading" className="rounded-t-[3.5rem] rounded-b-2xl bg-deep-sea p-6 text-paper sm:p-8">
            <p className="eyebrow text-brass">Needs review</p>
            <h2
              id="pending-cancellations-heading"
              className="mt-3 font-display text-[1.9rem] leading-none font-[350]"
            >
              Cancellation queue
            </h2>
            <p className="mt-3 font-serif text-[0.96rem] leading-relaxed text-paper/75">
              {dashboard.pendingCancellations.length === 0
                ? "No guest cancellation requests are waiting for a decision."
                : `${dashboard.pendingCancellations.length} guest request${dashboard.pendingCancellations.length === 1 ? " is" : "s are"} waiting for review.`}
            </p>
            {dashboard.pendingCancellations.length > 0 ? (
              <ul className="mt-5 space-y-4 border-t border-paper/15 pt-5">
                {dashboard.pendingCancellations.slice(0, 4).map((item) => (
                  <li key={item.requestId}>
                    <Link
                      href="/staff/cancellations"
                      className="group block"
                    >
                      <span className="block font-sans text-[0.84rem] font-medium text-paper group-hover:text-brass">
                        {item.guestName}
                      </span>
                      <span className="mt-0.5 block font-sans text-[0.7rem] text-paper/60">
                        {item.reference} · {item.checkInDate} → {item.checkOutDate}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link
              href="/staff/cancellations"
              className="mt-6 inline-flex items-center gap-2 font-sans text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-paper transition-colors hover:text-brass"
            >
              Open cancellation queue <span aria-hidden="true">→</span>
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
