/**
 * Photo-only seed for Maison Étoile.
 *
 * Run with: npm run db:seed:photos
 *
 * Upserts the curated photos from `src/content/room-photos.ts` into the
 * existing `room_photos` table for the five seeded room types. It only writes
 * to `room_photos`: room types, rooms, rates, offers, staff, settings and
 * booking tables are never modified. Re-running is safe and idempotent
 * because every photo has a deterministic id.
 *
 * Requires the catalogue to be seeded first (`npm run db:seed` on an empty
 * database, or an already-populated hotel database).
 */
import "dotenv/config";
import { roomPhotoSeeds } from "../src/content/room-photos";
import { db, pool } from "../src/db";
import * as schema from "../src/db/schema";
import { inspectDatabase } from "./database-inspection";
import { seedRoomPhotos } from "./room-photos-seed";

const REQUIRED_PHOTO_TABLES = ["room_types", "room_photos"] as const;

async function main(): Promise<void> {
  const snapshot = await inspectDatabase(pool);
  const missingTables = REQUIRED_PHOTO_TABLES.filter(
    (table) => !snapshot.tableNames.includes(table),
  );
  if (missingTables.length > 0) {
    throw new Error(
      `Database is not migrated; missing tables: ${missingTables.join(", ")}. Run npm run db:migrate first.`,
    );
  }

  const roomTypeRows = await db
    .select({ id: schema.roomTypes.id, slug: schema.roomTypes.slug })
    .from(schema.roomTypes);
  const roomTypeIdBySlug = new Map(roomTypeRows.map((row) => [row.slug, row.id]));

  const missingSlugs = [...new Set(roomPhotoSeeds.map((photo) => photo.roomTypeSlug))].filter(
    (slug) => !roomTypeIdBySlug.has(slug),
  );
  if (missingSlugs.length > 0) {
    throw new Error(
      `Missing room types for photos: ${missingSlugs.join(", ")}. Seed the catalogue first.`,
    );
  }

  const summary = await seedRoomPhotos(roomTypeIdBySlug);

  console.log("Maison Étoile room photo seed complete.");
  console.log(`  Room types : ${summary.roomTypes}`);
  console.log(
    `  Photos     : ${summary.photos} (${summary.created} created, ${summary.updated} updated)`,
  );
}

main()
  .catch((error: unknown) => {
    const code = (error as { code?: string }).code;
    if (code) {
      console.error(`Photo seed failed (${code}).`);
      if (code === "ENOTFOUND") {
        console.error(
          "Railway *.railway.internal hostnames only resolve inside Railway. From this machine use MYSQL_PUBLIC_URL as DATABASE_URL.",
        );
      }
    } else {
      console.error(
        error instanceof Error ? `Photo seed failed: ${error.message}` : "Photo seed failed.",
      );
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
