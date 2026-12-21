import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { roomTypeSeeds, type MotifKey } from "@/content/catalog";
import { db } from "@/db";
import { roomPhotos, rooms, roomTypeBaseRates, roomTypes } from "@/db/schema";

/**
 * Read model for the public storefront.
 *
 * Everything here is read-only. It reads the active catalogue from the
 * database and never duplicates availability or pricing rules; those stay in
 * `@/modules/booking/availability` and `@/modules/pricing/pricing`.
 */
export type StorefrontPhoto = {
  id: string;
  url: string;
  altText: string;
};

export type StorefrontRoomType = {
  id: string;
  slug: string;
  name: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  sortOrder: number;
  roomCount: number;
  roomLabels: string[];
  lowestNightlyRateMinor: number | null;
  photos: StorefrontPhoto[];
  /** Presentational tagline from the catalogue seed, when one matches the slug. */
  tagline: string | null;
  /** Presentational motif used when no photography has been uploaded yet. */
  motif: MotifKey;
};

type RoomTypeRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  maxGuests: number;
  amenities: string[];
  sortOrder: number;
};

const seedBySlug = new Map(roomTypeSeeds.map((seed) => [seed.slug, seed]));

const roomTypeColumns = {
  id: roomTypes.id,
  slug: roomTypes.slug,
  name: roomTypes.name,
  description: roomTypes.description,
  maxGuests: roomTypes.maxGuests,
  amenities: roomTypes.amenities,
  sortOrder: roomTypes.sortOrder,
};

async function decorateRoomTypes(rows: RoomTypeRow[]): Promise<StorefrontRoomType[]> {
  if (rows.length === 0) {
    return [];
  }

  const ids = rows.map((row) => row.id);

  const [roomRows, rateRows, photoRows] = await Promise.all([
    db
      .select({ roomTypeId: rooms.roomTypeId, label: rooms.label })
      .from(rooms)
      .where(and(eq(rooms.active, true), inArray(rooms.roomTypeId, ids)))
      .orderBy(asc(rooms.label)),
    db
      .select({
        roomTypeId: roomTypeBaseRates.roomTypeId,
        lowestRate: sql<number>`min(${roomTypeBaseRates.nightlyRateMinor})`,
      })
      .from(roomTypeBaseRates)
      .where(inArray(roomTypeBaseRates.roomTypeId, ids))
      .groupBy(roomTypeBaseRates.roomTypeId),
    db
      .select({
        id: roomPhotos.id,
        roomTypeId: roomPhotos.roomTypeId,
        url: roomPhotos.url,
        altText: roomPhotos.altText,
      })
      .from(roomPhotos)
      .where(inArray(roomPhotos.roomTypeId, ids))
      .orderBy(asc(roomPhotos.sortOrder), asc(roomPhotos.id)),
  ]);

  const labelsByType = new Map<string, string[]>();
  for (const row of roomRows) {
    const labels = labelsByType.get(row.roomTypeId) ?? [];
    labels.push(row.label);
    labelsByType.set(row.roomTypeId, labels);
  }

  const lowestRateByType = new Map<string, number>();
  for (const row of rateRows) {
    const value = Number(row.lowestRate);
    if (Number.isInteger(value) && value > 0) {
      lowestRateByType.set(row.roomTypeId, value);
    }
  }

  const photosByType = new Map<string, StorefrontPhoto[]>();
  for (const row of photoRows) {
    const photos = photosByType.get(row.roomTypeId) ?? [];
    photos.push({ id: row.id, url: row.url, altText: row.altText });
    photosByType.set(row.roomTypeId, photos);
  }

  return rows.map((row) => {
    const seed = seedBySlug.get(row.slug);
    const labels = labelsByType.get(row.id) ?? [];
    return {
      ...row,
      roomCount: labels.length,
      roomLabels: labels,
      lowestNightlyRateMinor: lowestRateByType.get(row.id) ?? null,
      photos: photosByType.get(row.id) ?? [],
      tagline: seed?.tagline ?? null,
      motif: seed?.motif ?? "arch",
    };
  });
}

export async function listStorefrontRoomTypes(): Promise<StorefrontRoomType[]> {
  const rows = await db
    .select(roomTypeColumns)
    .from(roomTypes)
    .where(eq(roomTypes.active, true))
    .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.name));

  return decorateRoomTypes(rows);
}

export async function getStorefrontRoomTypeBySlug(
  slug: string,
): Promise<StorefrontRoomType | null> {
  if (!slug) {
    return null;
  }

  const [row] = await db
    .select(roomTypeColumns)
    .from(roomTypes)
    .where(and(eq(roomTypes.slug, slug), eq(roomTypes.active, true)))
    .limit(1);

  if (!row) {
    return null;
  }

  const [decorated] = await decorateRoomTypes([row]);
  return decorated ?? null;
}
