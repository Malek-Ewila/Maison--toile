import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/page-header";
import { StaffNotice } from "@/components/staff/staff-notice";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { formatEgpFromMinor } from "@/lib/money";
import { requireAdmin } from "@/lib/staff-session";
import { getStayDateReport, type StayDateReport } from "@/modules/admin/reports";
import {
  addDaysToStayDate,
  hotelDateString,
  isValidStayDate,
  parseStayDateToUtcMs,
} from "@/modules/booking/dates";
import { BookingError } from "@/modules/booking/errors";
import { getBookingSettings } from "@/modules/settings/service";

export const metadata: Metadata = {
  title: "Stay-date reports",
  description: "Occupancy, booked room-nights and net room revenue distributed across stay dates.",
};

export const dynamic = "force-dynamic";

const MS_PER_DAY = 86_400_000;

function formatPercentValue(value: number): string {
  return `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value)}%`;
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="border-t border-ink/15 pt-3">
      <dt className="font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/50">
        {label}
      </dt>
      <dd className="mt-1.5 font-display text-[1.7rem] leading-none font-[380] tabular-nums">
        {value}
      </dd>
      {hint ? <p className="mt-1.5 font-sans text-[0.68rem] text-ink/45">{hint}</p> : null}
    </div>
  );
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ startDate?: string | string[]; endDate?: string | string[] }>;
}) {
  const [, params, settings] = await Promise.all([
    requireAdmin(),
    searchParams,
    getBookingSettings(db),
  ]);

  const defaultStart = hotelDateString(new Date(), settings.hotelTimezone);
  const defaultEnd = addDaysToStayDate(defaultStart, 7);
  const rawStart = typeof params.startDate === "string" ? params.startDate.trim() : "";
  const rawEnd = typeof params.endDate === "string" ? params.endDate.trim() : "";

  let startDate = defaultStart;
  let endDate = defaultEnd;
  let rangeError: string | null = null;

  if (rawStart || rawEnd) {
    if (!isValidStayDate(rawStart) || !isValidStayDate(rawEnd)) {
      rangeError = "Enter valid start and end calendar dates.";
    } else if (rawStart >= rawEnd) {
      rangeError = "End date must be after start date.";
    } else {
      const nights = Math.round(
        (parseStayDateToUtcMs(rawEnd) - parseStayDateToUtcMs(rawStart)) / MS_PER_DAY,
      );
      if (nights > 366) {
        rangeError = "Reports are limited to a range of 366 nights.";
      } else {
        startDate = rawStart;
        endDate = rawEnd;
      }
    }
  }

  let report: StayDateReport | null = null;
  let reportError: string | null = rangeError;
  if (!reportError) {
    try {
      report = await getStayDateReport({ startDate, endDate });
    } catch (error) {
      if (error instanceof BookingError) {
        reportError = error.message;
      } else {
        throw error;
      }
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      <AdminPageHeader
        eyebrow="Administration · Reporting"
        title="Stay-date"
        script="performance."
        body="Booked room-nights, occupancy and net room revenue distributed across each stay date from stored reservation night snapshots. Cancelled, expired and pending-payment holds are excluded."
      />

      <section aria-label="Report range" className="mt-8">
        <form
          method="get"
          action="/staff/admin/reports"
          className="flex flex-wrap items-end gap-x-5 gap-y-4 rounded-2xl border border-ink/10 bg-paper p-5"
        >
          <div>
            <label
              htmlFor="report-start"
              className="block font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60"
            >
              Start date (first night)
            </label>
            <input
              id="report-start"
              name="startDate"
              type="date"
              required
              defaultValue={startDate}
              className="mt-1.5 h-10 border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.9rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
            />
          </div>
          <div>
            <label
              htmlFor="report-end"
              className="block font-sans text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-ink/60"
            >
              End date (exclusive)
            </label>
            <input
              id="report-end"
              name="endDate"
              type="date"
              required
              defaultValue={endDate}
              className="mt-1.5 h-10 border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.9rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
            />
          </div>
          <button type="submit" className={buttonVariants({ size: "md" })}>
            Run report
          </button>
          <p className="font-sans text-[0.7rem] text-ink/50">
            Hotel timezone: {settings.hotelTimezone}
          </p>
        </form>
      </section>

      {reportError ? (
        <StaffNotice className="mt-5" tone="error" message={reportError} />
      ) : report ? (
        <>
          <section aria-labelledby="summary-heading" className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4">
              <div>
                <p className="eyebrow text-terracotta">Range summary</p>
                <h2 id="summary-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
                  {report.startDate} → {report.endDate}
                </h2>
              </div>
              <p className="font-sans text-[0.72rem] text-ink/55">
                {report.nights} night{report.nights === 1 ? "" : "s"} · {report.roomCount} active
                sellable room{report.roomCount === 1 ? "" : "s"} · {report.totalRoomNights} total
                room-nights
              </p>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
              <Metric
                label="Booked room-nights"
                value={new Intl.NumberFormat("en-GB").format(report.bookedRoomNights)}
              />
              <Metric
                label="Occupancy"
                value={formatPercentValue(report.occupancyPercent)}
                hint="booked / active sellable room-nights"
              />
              <Metric
                label="Blocked room-nights"
                value={new Intl.NumberFormat("en-GB").format(report.blockedRoomNights)}
                hint="reported separately; never counted as booked"
              />
              <Metric
                label="Reservations"
                value={new Intl.NumberFormat("en-GB").format(report.reservationCount)}
                hint="confirmed, in-house or checked out"
              />
              <Metric
                label="Net room revenue"
                value={formatEgpFromMinor(report.netRoomRevenueMinor)}
                hint="stored nightly net, fees excluded"
              />
              <Metric
                label="Avg net nightly rate"
                value={formatEgpFromMinor(report.averageNetNightlyRateMinor)}
                hint="net room revenue / booked room-nights"
              />
            </dl>
          </section>

          <section aria-labelledby="daily-heading" className="mt-12">
            <div className="border-b border-ink/10 pb-4">
              <p className="eyebrow text-terracotta">Night by night</p>
              <h2 id="daily-heading" className="mt-2 font-display text-[1.9rem] leading-none font-[360]">
                Stay-date distribution
              </h2>
            </div>
            <div className="mt-5 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
              <table className="w-full min-w-[680px] border-collapse text-left font-sans text-[0.78rem]">
                <thead>
                  <tr className="border-b border-ink/15 text-[0.6rem] uppercase tracking-[0.14em] text-ink/55">
                    <th scope="col" className="px-4 py-3 font-semibold">Stay date</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Booked room-nights</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Blocked room-nights</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Occupancy</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Net room revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {report.daily.map((row) => (
                    <tr key={row.stayDate}>
                      <td className="px-4 py-3 tabular-nums text-ink">{row.stayDate}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink/75">
                        {row.bookedRoomNights}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink/75">
                        {row.blockedRoomNights}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-1.5 w-28 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
                            <div
                              className="h-full rounded-full bg-terracotta"
                              style={{ width: `${Math.min(100, Math.max(0, row.occupancyPercent))}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-ink/65">
                            {formatPercentValue(row.occupancyPercent)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {formatEgpFromMinor(row.netRoomRevenueMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 max-w-3xl font-sans text-[0.72rem] leading-relaxed text-ink/50">
              Net room revenue is the sum of stored nightly base-rate-minus-discount snapshots for
              confirmed, checked-in and checked-out reservations, allocated to the night it covers.
              It is not cash collected, excludes fees and is never derived from payment rows or the
              current pricing matrix.{" "}
              <Link
                href="/staff/admin/activity"
                className="text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
              >
                View audit activity →
              </Link>
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
