import { cn } from "@/lib/utils";
import { enumerateStayDates } from "@/modules/booking/dates";
import { formatGuests, formatNights, formatStayRange } from "@/modules/storefront/format";
import type { StayQuery } from "@/modules/storefront/search";

export function StaySummary({
  query,
  nightCount,
  className,
}: {
  query: StayQuery;
  nightCount?: number;
  className?: string;
}) {
  const nights = nightCount ?? enumerateStayDates(query.checkInDate, query.checkOutDate).length;

  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-ink/70",
        className,
      )}
    >
      <span>{formatStayRange(query.checkInDate, query.checkOutDate)}</span>
      <span aria-hidden="true">·</span>
      <span>{formatNights(nights)}</span>
      <span aria-hidden="true">·</span>
      <span>{formatGuests(query.guestCount)}</span>
    </p>
  );
}
