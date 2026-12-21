import { roomPhotoSeeds } from "../src/content/room-photos";
import { db } from "../src/db";
import * as schema from "../src/db/schema";

export type RoomPhotoSeedSummary = {
  roomTypes: number;
  photos: number;
  created: number;
  updated: number;
};

/**
 * Idempotent photo-only upsert. Touches `room_photos` only and never creates
 * or modifies room types, rooms, rates, offers, staff or settings.
 *
 * Rows are keyed by the deterministic id from `src/content/room-photos.ts`, so
 * re-running updates the same rows (url, alt text, order) with no duplicates.
 */
export async function seedRoomPhotos(
  roomTypeIdBySlug: ReadonlyMap<string, string>,
): Promise<RoomPhotoSeedSummary> {
  const existingRows = await db
    .select({ id: schema.roomPhotos.id })
    .from(schema.roomPhotos);
  const existingIds = new Set(existingRows.map((row) => row.id));

  const summary: RoomPhotoSeedSummary = {
    roomTypes: 0,
    photos: 0,
    created: 0,
    updated: 0,
  };
  const seenRoomTypes = new Set<string>();

  for (const photo of roomPhotoSeeds) {
    const roomTypeId = roomTypeIdBySlug.get(photo.roomTypeSlug);
    if (!roomTypeId) {
      throw new Error(
        `Room photo "${photo.id}" references unknown room type "${photo.roomTypeSlug}".`,
      );
    }
    if (photo.id.length > 36) {
      throw new Error(`Room photo id "${photo.id}" exceeds 36 characters.`);
    }

    await db
      .insert(schema.roomPhotos)
      .values({
        id: photo.id,
        roomTypeId,
        url: photo.url,
        altText: photo.altText,
        sortOrder: photo.sortOrder,
      })
      .onDuplicateKeyUpdate({
        set: {
          roomTypeId,
          url: photo.url,
          altText: photo.altText,
          sortOrder: photo.sortOrder,
        },
      });

    seenRoomTypes.add(photo.roomTypeSlug);
    summary.photos += 1;
    if (existingIds.has(photo.id)) summary.updated += 1;
    else summary.created += 1;
  }

  summary.roomTypes = seenRoomTypes.size;
  return summary;
}
