/**
 * Curated room photography for Maison Étoile.
 *
 * Images live under `public/images/rooms/<room-type-slug>/` and are served
 * from the site itself, so the storefront does not depend on third-party
 * image hosts at runtime. Each photo is stored in `room_photos` with a
 * deterministic id derived from the room type slug and its display order;
 * re-running the photo seed updates the same rows instead of inserting
 * duplicates.
 *
 * Sources and licences are documented in `docs/IMPLEMENTATION.md` (Unsplash
 * License / Pexels License).
 */

export type RoomPhotoGroupSeed = {
  roomTypeSlug: string;
  photos: readonly {
    fileName: string;
    altText: string;
  }[];
};

export type RoomPhotoSeed = {
  /** Deterministic id, at most 36 characters to fit the `room_photos.id` column. */
  id: string;
  roomTypeSlug: string;
  /** Site-relative public path stored in `room_photos.url`. */
  url: string;
  altText: string;
  sortOrder: number;
};

export const roomPhotoGroups = [
  {
    roomTypeSlug: "jasmine-classic",
    photos: [
      {
        fileName: "01-garden-bedroom.jpg",
        altText:
          "Warm teak-panelled Jasmine Classic bedroom with a writing desk and doors open onto the courtyard garden",
      },
      {
        fileName: "02-garden-linen-bed.jpg",
        altText:
          "Jasmine Classic bed dressed in white cotton linen beside open doors onto a sunlit garden",
      },
      {
        fileName: "03-rainfall-shower.jpg",
        altText:
          "Dark marble walk-in shower with a rainfall head, glass screen and timber ceiling",
      },
    ],
  },
  {
    roomTypeSlug: "nile-view-deluxe",
    photos: [
      {
        fileName: "01-corner-sitting-room.jpg",
        altText:
          "Nile View Deluxe corner with a deep armchair, warm lamps and glazed doors opening onto a leafy balcony",
      },
      {
        fileName: "02-juliet-balcony.jpg",
        altText:
          "Juliet balcony with a small table and chairs looking out over the water and city skyline",
      },
      {
        fileName: "03-soaking-tub.jpg",
        altText:
          "Deep freestanding soaking tub beside a large window and warm timber wall panelling",
      },
    ],
  },
  {
    roomTypeSlug: "courtyard-suite",
    photos: [
      {
        fileName: "01-sitting-room.jpg",
        altText:
          "Arcaded Courtyard Suite sitting room with a high timber ceiling, terracotta sofas and patterned tile floor",
      },
      {
        fileName: "02-arcaded-courtyard.jpg",
        altText:
          "Arcaded courtyard with keyhole arches, potted palms and a turquoise reflecting pool",
      },
      {
        fileName: "03-walk-in-shower.jpg",
        altText:
          "Marble bathroom with brass rainfall shower heads and a walk-in shower",
      },
    ],
  },
  {
    roomTypeSlug: "levantine-family-suite",
    photos: [
      {
        fileName: "01-chamber-garden-view.jpg",
        altText:
          "Levantine Family Suite chamber with two beds, a woven lantern and garden doors open onto greenery",
      },
      {
        fileName: "02-second-chamber.jpg",
        altText:
          "Second connected chamber with twin beds, patterned runners and softly filtered linen curtains",
      },
      {
        fileName: "03-dining-nook.jpg",
        altText:
          "Shared dining nook with arched plaster shelves, woven chairs and a striped banquette",
      },
      {
        fileName: "04-patterned-tiles.jpg",
        altText:
          "Afternoon sunlight across the suite's patterned Moroccan mosaic floor tiles",
      },
      {
        fileName: "05-marble-bathroom.jpg",
        altText:
          "Marble family bathroom with a timber vanity, walk-in rain shower and veined stone bath",
      },
    ],
  },
  {
    roomTypeSlug: "atelier-terrace-suite",
    photos: [
      {
        fileName: "01-rooftop-terrace.jpg",
        altText:
          "Covered rooftop terrace with potted plants, candle lanterns and a view across the city rooftops",
      },
      {
        fileName: "02-planted-lounge.jpg",
        altText:
          "Private planted terrace lounge with cushioned seating and shaded greenery",
      },
      {
        fileName: "03-studio-workspace.jpg",
        altText:
          "Sunlit atelier workspace with a timber desk, terracotta chair and tall garden window",
      },
      {
        fileName: "04-sunlit-reading-nook.jpg",
        altText:
          "Golden afternoon light through jasmine foliage onto a cushioned reading chair",
      },
      {
        fileName: "05-outdoor-shower.jpg",
        altText:
          "Outdoor rain shower with a brass head spraying against lush greenery",
      },
    ],
  },
] as const satisfies readonly RoomPhotoGroupSeed[];

export function roomPhotoId(roomTypeSlug: string, sortOrder: number): string {
  return `photo-${roomTypeSlug}-${String(sortOrder).padStart(2, "0")}`;
}

export const roomPhotoSeeds: readonly RoomPhotoSeed[] = roomPhotoGroups.flatMap((group) =>
  group.photos.map((photo, index) => {
    const sortOrder = index + 1;
    return {
      id: roomPhotoId(group.roomTypeSlug, sortOrder),
      roomTypeSlug: group.roomTypeSlug,
      url: `/images/rooms/${group.roomTypeSlug}/${photo.fileName}`,
      altText: photo.altText,
      sortOrder,
    };
  }),
);
