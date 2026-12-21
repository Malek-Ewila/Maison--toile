import type { AvailabilitySearchResult } from "@/modules/booking/availability";
import type { StayQuote } from "@/modules/pricing/pricing";
import type { StorefrontRoomType } from "./catalog";
import type { StayQuery } from "./search";

export type RoomStayState =
  | { kind: "available"; availableRoomCount: number; quote: StayQuote }
  | { kind: "unavailable"; maxGuests: number }
  | { kind: "over-capacity"; maxGuests: number };

/**
 * Translate the kernel's availability result into the state a room type is
 * shown in for one search. Capacity is checked first so a party that is too
 * large for a room type is told why, even though the kernel omits that type
 * from its eligibility list.
 */
export function resolveRoomStayState(
  roomType: Pick<StorefrontRoomType, "id" | "maxGuests">,
  query: StayQuery,
  result: AvailabilitySearchResult | null,
): RoomStayState {
  if (query.guestCount > roomType.maxGuests) {
    return { kind: "over-capacity", maxGuests: roomType.maxGuests };
  }

  const match = result?.roomTypes.find((entry) => entry.roomType.id === roomType.id);
  if (!match || match.availableRoomCount === 0) {
    return { kind: "unavailable", maxGuests: roomType.maxGuests };
  }

  return {
    kind: "available",
    availableRoomCount: match.availableRoomCount,
    quote: match.quote,
  };
}
