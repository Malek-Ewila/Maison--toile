import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { RoomMotif } from "@/components/room-motif";
import { cn } from "@/lib/utils";
import { formatEgpFromMinor } from "@/lib/money";
import type { StorefrontRoomType } from "@/modules/storefront/catalog";
import { formatGuests, formatNights } from "@/modules/storefront/format";
import { roomDetailHref, type StayQuery } from "@/modules/storefront/search";
import type { RoomStayState } from "@/modules/storefront/stay-state";

export function RoomCard({
  roomType,
  state,
  query,
  className,
}: {
  roomType: StorefrontRoomType;
  state?: RoomStayState;
  query?: StayQuery | null;
  className?: string;
}) {
  const href = roomDetailHref(roomType.slug, query ?? null);
  const leadPhoto = roomType.photos[0];

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-t-[5.5rem] rounded-b-2xl border border-brass/25 bg-paper shadow-[0_24px_60px_-42px_rgba(31,42,42,0.45)] transition-shadow duration-500 ease-editorial hover:shadow-[0_30px_70px_-38px_rgba(31,42,42,0.5)]",
        className,
      )}
    >
      <Link
        href={href}
        aria-label={`View ${roomType.name}`}
        className="group relative block aspect-[4/3] overflow-hidden bg-deep-sea focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-terracotta"
      >
        {leadPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={leadPhoto.url}
            alt={leadPhoto.altText}
            className="h-full w-full object-cover transition-transform duration-500 ease-editorial group-hover:scale-[1.03]"
          />
        ) : (
          <RoomMotif
            motif={roomType.motif}
            className="transition-transform duration-500 ease-editorial group-hover:scale-[1.03]"
          />
        )}

        <span className="absolute left-4 top-4 rounded-full border border-paper/25 bg-deep-sea/80 px-3 py-1 font-sans text-[0.5625rem] font-medium uppercase tracking-[0.18em] text-paper/85">
          {leadPhoto ? "Room" : "Illustration"}
        </span>

        {state?.kind === "available" ? (
          <span className="absolute right-4 top-4 rounded-full border border-paper/25 bg-paper/95 px-3 py-1 font-sans text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-deep-sea">
            {state.availableRoomCount}{" "}
            {state.availableRoomCount === 1 ? "room" : "rooms"} free
          </span>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-sans text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-terracotta">
            {roomType.tagline ?? "Maison Étoile"}
          </span>
          <span className="font-sans text-[0.625rem] font-medium uppercase tracking-[0.16em] text-ink/70">
            {roomType.roomCount} {roomType.roomCount === 1 ? "room" : "rooms"}
          </span>
        </div>

        <h3 className="mt-2.5 font-display text-[1.65rem] leading-[1.1] font-[360] tracking-[-0.02em]">
          <Link
            href={href}
            className="transition-colors duration-300 hover:text-terracotta focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-terracotta"
          >
            {roomType.name}
          </Link>
        </h3>

        <p className="mt-3 font-serif text-[0.98rem] leading-[1.68] text-ink/72">
          {roomType.description}
        </p>

        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Amenities">
          {roomType.amenities.slice(0, 3).map((amenity) => (
            <li
              key={amenity}
              className="rounded-full border border-ink/10 bg-paper-deep/70 px-2.5 py-1 font-sans text-[0.625rem] tracking-[0.02em] text-ink/75"
            >
              {amenity}
            </li>
          ))}
          {roomType.amenities.length > 3 ? (
            <li className="px-1 py-1 font-sans text-[0.625rem] text-ink/70">
              +{roomType.amenities.length - 3} more
            </li>
          ) : null}
        </ul>

        <div className="mt-6 flex flex-1 flex-col justify-end border-t border-ink/10 pt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-ink/70">
                {state?.kind === "available"
                  ? "Stay total"
                  : state?.kind === "unavailable"
                    ? "Availability"
                    : state?.kind === "over-capacity"
                      ? "Capacity"
                      : "From"}
              </p>

              {state?.kind === "available" ? (
                <p className="mt-1 font-display text-[1.5rem] leading-none font-[380] text-deep-sea">
                  {formatEgpFromMinor(state.quote.totalMinor)}
                  <span className="ml-1.5 font-sans text-[0.625rem] font-medium uppercase tracking-[0.14em] text-ink/70">
                    total
                  </span>
                </p>
              ) : state?.kind === "unavailable" ? (
                <p className="mt-1 font-display text-[1.35rem] leading-tight font-[360] text-ink/70">
                  Not available
                </p>
              ) : state?.kind === "over-capacity" ? (
                <p className="mt-1 font-display text-[1.35rem] leading-tight font-[360] text-ink/70">
                  Sleeps up to {state.maxGuests}
                </p>
              ) : roomType.lowestNightlyRateMinor !== null ? (
                <p className="mt-1 font-display text-[1.5rem] leading-none font-[380] text-deep-sea">
                  {formatEgpFromMinor(roomType.lowestNightlyRateMinor)}
                  <span className="ml-1.5 font-sans text-[0.625rem] font-medium uppercase tracking-[0.14em] text-ink/70">
                    / night
                  </span>
                </p>
              ) : (
                <p className="mt-1 font-display text-[1.35rem] leading-tight font-[360] text-ink/70">
                  Rate on request
                </p>
              )}
            </div>

            <Badge tone="sage">Up to {roomType.maxGuests} guests</Badge>
          </div>

          {state?.kind === "available" && query ? (
            <p className="mt-2.5 font-sans text-[0.6875rem] leading-relaxed text-ink/70">
              {formatNights(state.quote.nights.length)} · {formatGuests(query.guestCount)} · exact
              breakdown on the room page.
            </p>
          ) : state?.kind === "unavailable" ? (
            <p className="mt-2.5 font-sans text-[0.6875rem] leading-relaxed text-ink/70">
              No rooms of this type are free for the selected dates. Try different dates or
              another room.
            </p>
          ) : state?.kind === "over-capacity" && query ? (
            <p className="mt-2.5 font-sans text-[0.6875rem] leading-relaxed text-ink/70">
              Your party of {query.guestCount} is larger than this room type. Choose fewer guests
              or a larger room.
            </p>
          ) : (
            <p className="mt-2.5 font-sans text-[0.6875rem] leading-relaxed text-ink/70">
              Choose dates to see live availability and the exact total in EGP.
            </p>
          )}

          <Link
            href={href}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "mt-5 w-full sm:w-auto sm:self-start",
            )}
          >
            {state?.kind === "available" ? "View stay & price" : "View room"}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
