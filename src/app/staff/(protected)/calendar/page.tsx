import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireStaff } from "@/lib/staff-session";
import { addDaysToStayDate } from "@/modules/booking/dates";
import { loadRoomCalendar } from "@/modules/reception/queries";
import { calendarCellLabel } from "@/modules/staff/presentation";

export const metadata: Metadata = {
  title: "Room rack",
  description: "18-room availability calendar for the Maison Étoile front desk.",
};

export const dynamic = "force-dynamic";

const cellStyles: Record<string, string> = {
  available: "bg-paper-deep/35 text-ink/35",
  held: "bg-brass/25 text-ink",
  booked: "bg-deep-sea/85 text-paper",
  in_house: "bg-sage/80 text-ink",
  stayed: "bg-sage/35 text-ink/70",
  blocked: "bg-terracotta/75 text-paper",
  inactive: "bg-ink/10 text-ink/35",
};

const legend = [
  ["available", "Free"],
  ["held", "Hold (15 min)"],
  ["booked", "Booked"],
  ["in_house", "In house"],
  ["stayed", "Checked out"],
  ["blocked", "Blocked"],
] as const;

function defaultStart(today: string, startParam: string | null): string {
  return startParam && /^\d{4}-\d{2}-\d{2}$/.test(startParam) ? startParam : today;
}

function calendarHref(start: string, days: number): string {
  return `/staff/calendar?start=${encodeURIComponent(start)}&days=${days}`;
}

function shortDate(value: string): string {
  const [, month, day] = value.split("-");
  return `${day}/${month}`;
}

export default async function StaffCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string | string[]; days?: string | string[] }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const rawStart = typeof params.start === "string" ? params.start : null;
  const rawDays = typeof params.days === "string" ? Number(params.days) : 14;
  const requestedDays = [7, 14, 21, 31].includes(rawDays) ? rawDays : 14;

  const bootstrap = await loadRoomCalendar();
  const startDate = defaultStart(bootstrap.startDate, rawStart);
  const calendar = await loadRoomCalendar({ startDate, days: requestedDays });

  const previousHref = calendarHref(addDaysToStayDate(calendar.startDate, -calendar.days), calendar.days);
  const nextHref = calendarHref(addDaysToStayDate(calendar.startDate, calendar.days), calendar.days);

  return (
    <div className="mx-auto max-w-[90rem] px-6 py-10 lg:px-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <p className="eyebrow text-terracotta">Reception · Room rack</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,4.5vw,3.6rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Every room,{" "}
            <span className="script-accent inline-block pb-2 text-[1.02em] leading-[0.82] font-normal text-terracotta">
              every night.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl font-serif text-[1.04rem] leading-[1.72] text-ink/70">
            {calendar.startDate} to {calendar.endDate} · {calendar.days} nights. Pending holds
            release automatically after fifteen minutes. Blocked nights never cancel reservations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={previousHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            ← Earlier
          </Link>
          <Link href={calendarHref(calendar.startDate, calendar.days)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Today
          </Link>
          <Link href={nextHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Later →
          </Link>
        </div>
      </div>

      <div className="mt-7 flex flex-wrap items-end justify-between gap-5 border-y border-ink/10 py-4">
        <form method="get" className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="rack-start" className="block font-sans text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
              Start date
            </label>
            <input
              id="rack-start"
              type="date"
              name="start"
              defaultValue={calendar.startDate}
              className="mt-1 h-9 rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.82rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
            />
          </div>
          <div>
            <label htmlFor="rack-days" className="block font-sans text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-ink/60">
              Nights
            </label>
            <select
              id="rack-days"
              name="days"
              defaultValue={String(calendar.days)}
              className="mt-1 h-9 rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.82rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50"
            >
              {[7, 14, 21, 31].map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            Update rack
          </button>
        </form>

        <ul className="flex flex-wrap gap-x-4 gap-y-2 font-sans text-[0.66rem] text-ink/65" aria-label="Rack legend">
          {legend.map(([kind, label]) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className={`inline-block h-3 w-3 rounded-sm ${cellStyles[kind].split(" ")[0]}`} aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
        <table className="w-full border-collapse text-left font-sans text-[0.72rem]">
          <caption className="sr-only">
            Room availability from {calendar.startDate} for {calendar.days} nights
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-[9.5rem] border-b border-r border-ink/15 bg-paper px-3 py-2.5 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-ink/55"
              >
                Room
              </th>
              {calendar.dates.map((date) => (
                <th
                  key={date}
                  scope="col"
                  className="min-w-[4.5rem] border-b border-ink/15 px-1 py-2.5 text-center text-[0.62rem] font-semibold tracking-[0.04em] text-ink/60"
                >
                  <span className="block">{shortDate(date)}</span>
                  <span className="mt-0.5 block font-normal text-[0.56rem] uppercase tracking-[0.12em] text-ink/35">
                    {new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(
                      new Date(`${date}T00:00:00Z`),
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {calendar.rooms.map((room) => (
              <tr key={room.id} className="border-b border-ink/8 last:border-b-0">
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-ink/15 bg-paper px-3 py-2.5 font-normal"
                >
                  <span className="block font-sans text-[0.8rem] font-semibold text-ink">
                    {room.label}
                  </span>
                  <span className="mt-0.5 block text-[0.62rem] text-ink/50">{room.roomTypeName}</span>
                  {!room.active ? (
                    <Badge tone="terracotta" className="mt-1">
                      Inactive
                    </Badge>
                  ) : null}
                </th>
                {room.cells.map((cell) => {
                  const description = `${room.label} on ${cell.stayDate}: ${calendarCellLabel(cell.kind)}${cell.guestName ? ` — ${cell.guestName}` : cell.kind === "blocked" && cell.label ? ` — ${cell.label}` : ""}`;
                  const content = (
                    <>
                      <span className="sr-only">{description}</span>
                      <span aria-hidden="true" className="block truncate px-1">
                        {cell.kind === "available"
                          ? "·"
                          : cell.kind === "blocked"
                            ? "Block"
                            : cell.kind === "inactive"
                              ? "—"
                              : cell.guestName?.split(" ")[0] ?? calendarCellLabel(cell.kind)}
                      </span>
                    </>
                  );
                  return (
                    <td key={cell.stayDate} className="h-12 border-r border-ink/8 p-0.5 align-middle last:border-r-0">
                      {cell.reservationId ? (
                        <Link
                          href={`/staff/bookings/${cell.reservationId}`}
                          title={description}
                          className={`block rounded-sm px-1 py-1.5 text-center font-medium transition-opacity hover:opacity-80 ${cellStyles[cell.kind]}`}
                        >
                          {content}
                        </Link>
                      ) : (
                        <span
                          title={description}
                          className={`block rounded-sm px-1 py-1.5 text-center ${cellStyles[cell.kind]}`}
                        >
                          {content}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {calendar.rooms.length === 0 ? (
        <p className="mt-6 font-serif text-ink/60">No rooms exist yet.</p>
      ) : null}
    </div>
  );
}
