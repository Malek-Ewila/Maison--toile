import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatEgpFromMinor } from "@/lib/money";
import { requireStaff } from "@/lib/staff-session";
import { reservationStatusValues } from "@/db/schema";
import { searchReceptionReservations } from "@/modules/reception/queries";
import {
  reservationStatusLabel,
  reservationStatusTone,
  sourceLabel,
} from "@/modules/staff/presentation";
import { formatStayRange } from "@/modules/storefront/format";

export const metadata: Metadata = {
  title: "Reservations",
  description: "Search Maison Étoile reservations by reference, guest or status.",
};

export const dynamic = "force-dynamic";

const selectClass =
  "h-11 w-full rounded-none border-0 border-b border-ink/25 bg-transparent px-0 font-sans text-[0.9rem] text-ink focus:border-terracotta focus:outline-2 focus:outline-offset-2 focus:outline-terracotta/50";

export default async function StaffBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; status?: string | string[] }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const status = typeof params.status === "string" ? params.status : "";
  const { results } = await searchReceptionReservations({ q, status });

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <p className="eyebrow text-terracotta">Reception · Reservations</p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,4.5vw,3.6rem)] leading-[1.02] font-[340] tracking-[-0.03em]">
            Find a{" "}
            <span className="script-accent inline-block pb-2 text-[1.02em] leading-[0.82] font-normal text-terracotta">
              booking.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl font-serif text-[1.04rem] leading-[1.72] text-ink/70">
            Search by guest name, reference, phone or email. Expired online holds are released
            before results load.
          </p>
        </div>
        <Link href="/staff/bookings/new" className={buttonVariants({ size: "md" })}>
          New phone booking
        </Link>
      </div>

      <form method="get" className="mt-8 grid gap-4 border-y border-ink/10 py-5 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
        <div>
          <label htmlFor="booking-search" className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/60">
            Reference, guest, phone or email
          </label>
          <input
            id="booking-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={100}
            placeholder="e.g. ME-… or guest name"
            className={selectClass}
          />
        </div>
        <div>
          <label htmlFor="booking-status" className="block font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-ink/60">
            Status
          </label>
          <select id="booking-status" name="status" defaultValue={status} className={selectClass}>
            <option value="">All statuses</option>
            {reservationStatusValues.map((value) => (
              <option key={value} value={value}>
                {reservationStatusLabel(value)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonVariants({ size: "md" })}>
            Search
          </button>
          {q || status ? (
            <Link href="/staff/bookings" className={buttonVariants({ variant: "ghost", size: "md" })}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <p className="mt-5 font-sans text-[0.72rem] uppercase tracking-[0.14em] text-ink/50" role="status">
        {results.length} reservation{results.length === 1 ? "" : "s"} shown
        {results.length === 100 ? " (latest 100)" : ""}
      </p>

      {results.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-ink/20 px-6 py-12 text-center">
          <p className="font-display text-[1.4rem] font-[380]">No matching reservations.</p>
          <p className="mt-2 font-serif text-[0.96rem] text-ink/60">
            Try a shorter search term, a different status, or create a phone booking.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-ink/10 bg-paper">
          <table className="w-full min-w-[760px] border-collapse text-left font-sans text-[0.8rem]">
            <thead>
              <tr className="border-b border-ink/15 text-[0.62rem] uppercase tracking-[0.14em] text-ink/55">
                <th scope="col" className="px-4 py-3 font-semibold">Reference</th>
                <th scope="col" className="px-4 py-3 font-semibold">Guest</th>
                <th scope="col" className="px-4 py-3 font-semibold">Room</th>
                <th scope="col" className="px-4 py-3 font-semibold">Stay</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/10">
              {results.map((reservation) => (
                <tr key={reservation.id} className="align-top transition-colors hover:bg-paper-deep/25">
                  <td className="px-4 py-3">
                    <Link
                      href={`/staff/bookings/${reservation.id}`}
                      className="font-semibold text-deep-sea underline-offset-4 hover:text-terracotta hover:underline"
                    >
                      {reservation.reference}
                    </Link>
                    <span className="mt-1 block text-[0.66rem] text-ink/50">
                      {sourceLabel(reservation.source)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-ink">{reservation.guestName}</span>
                    <span className="mt-0.5 block text-[0.68rem] text-ink/55">
                      {reservation.guestPhone}
                      {reservation.guestEmail ? ` · ${reservation.guestEmail}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink/75">
                    {reservation.roomLabel}
                    <span className="block text-[0.68rem] text-ink/50">{reservation.roomTypeName}</span>
                  </td>
                  <td className="px-4 py-3 text-ink/75">
                    {formatStayRange(reservation.checkInDate, reservation.checkOutDate)}
                    <span className="mt-0.5 block text-[0.68rem] text-ink/50">
                      {reservation.guestCount} guest{reservation.guestCount === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={reservationStatusTone(reservation.status)}>
                      {reservationStatusLabel(reservation.status)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink/75">
                    {formatEgpFromMinor(reservation.totalMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
