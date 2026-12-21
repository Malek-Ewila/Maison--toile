/**
 * Demo seed for Maison Étoile.
 *
 * Run with: npm run db:seed
 *
 * Seeds:
 *  - Two staff accounts (administrator + receptionist) with Better Auth
 *    credential accounts and scrypt password hashes.
 *  - Five room types and the 18 physical rooms.
 *  - Complete occupancy-based base rate matrices for every room type.
 *  - One example offer and one example seasonal rate rule.
 *  - Booking and cancellation-policy settings.
 *
 * Safety: the target database is inspected first. If any known table already
 * contains rows, the seed refuses to run so existing Railway data cannot be
 * overwritten. Set SEED_ALLOW_EXISTING=1 only when you intentionally want to
 * update demo rows in place. Rows are matched on natural keys; nothing is
 * dropped, truncated or reset.
 */
import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { demoOffers, demoRateRules, roomTypeSeeds, totalRoomCount } from "../src/content/catalog";
import { db, pool } from "../src/db";
import * as schema from "../src/db/schema";
import {
  DEFAULT_BOOKING_SETTINGS,
  DEFAULT_CANCELLATION_POLICY,
  SETTING_KEYS,
} from "../src/modules/settings/booking-policy";
import { inspectDatabase } from "./database-inspection";
import { seedRoomPhotos } from "./room-photos-seed";

const REQUIRED_SEED_TABLES = [
  "user",
  "account",
  "room_types",
  "rooms",
  "room_type_base_rates",
  "rate_rules",
  "rate_rule_rates",
  "offers",
  "offer_room_types",
  "settings",
] as const;

const seedEnvSchema = z.object({
  SEED_ADMIN_NAME: z.string().min(1).default("Amina Saleh"),
  SEED_ADMIN_EMAIL: z.email().default("admin@maisonetoile.example"),
  SEED_ADMIN_PASSWORD: z.string().min(10).default("MaisonAdmin!2026"),
  SEED_RECEPTION_NAME: z.string().min(1).default("Omar Hassan"),
  SEED_RECEPTION_EMAIL: z.email().default("reception@maisonetoile.example"),
  SEED_RECEPTION_PASSWORD: z.string().min(10).default("MaisonReception!2026"),
});

const parsedEnv = seedEnvSchema.safeParse(process.env);
if (!parsedEnv.success) {
  const details = parsedEnv.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid seed environment configuration:\n${details}`);
}
const seedEnv = parsedEnv.data;

type SeedSummary = {
  staffCreated: number;
  staffUpdated: number;
  roomTypes: number;
  rooms: number;
  baseRates: number;
  offers: number;
  rateRules: number;
  settings: number;
  photos: number;
};

function assertCompleteMatrix(
  label: string,
  rates: Record<number, number>,
  maxGuests: number,
): void {
  const expected = Array.from({ length: maxGuests }, (_, index) => index + 1);
  const actual = Object.keys(rates)
    .map(Number)
    .sort((a, b) => a - b);

  if (expected.length !== actual.length || expected.some((count, i) => count !== actual[i])) {
    throw new Error(
      `Rate matrix for ${label} must cover exactly guest counts 1..${maxGuests}; got [${actual.join(", ")}].`,
    );
  }

  for (const count of expected) {
    const amount = rates[count];
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error(`Rate for ${label} at ${count} guest(s) must be a positive integer in piastres.`);
    }
  }
}

async function upsertStaff(input: {
  name: string;
  email: string;
  password: string;
  role: schema.StaffRole;
}): Promise<{ id: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);

  const [existing] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);

  if (!existing) {
    const userId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(schema.user).values({
        id: userId,
        name: input.name,
        email,
        emailVerified: true,
        role: input.role,
        active: true,
      });
      await tx.insert(schema.account).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });
    });
    return { id: userId, created: true };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.user)
      .set({
        name: input.name,
        role: input.role,
        active: true,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(schema.user.id, existing.id));

    const [credentialAccount] = await tx
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.userId, existing.id),
          eq(schema.account.providerId, "credential"),
        ),
      )
      .limit(1);

    if (credentialAccount) {
      await tx
        .update(schema.account)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(eq(schema.account.id, credentialAccount.id));
    } else {
      await tx.insert(schema.account).values({
        id: crypto.randomUUID(),
        accountId: existing.id,
        providerId: "credential",
        userId: existing.id,
        password: passwordHash,
      });
    }
  });

  return { id: existing.id, created: false };
}

async function seed(): Promise<void> {
  const snapshot = await inspectDatabase(pool);
  const missingTables = REQUIRED_SEED_TABLES.filter(
    (table) => !snapshot.tableNames.includes(table),
  );
  if (missingTables.length > 0) {
    throw new Error(
      `Database is not migrated; missing tables: ${missingTables.join(", ")}. Run npm run db:migrate first.`,
    );
  }

  const existingRows = Object.values(snapshot.rowCounts).reduce((sum, count) => sum + count, 0);
  if (existingRows > 0 && process.env.SEED_ALLOW_EXISTING !== "1") {
    const populated = Object.entries(snapshot.rowCounts)
      .filter(([, count]) => count > 0)
      .map(([table, count]) => `${table}=${count}`)
      .join(", ");
    throw new Error(
      `Refusing to seed: the database already contains data (${populated}). Existing records are protected. Re-run with SEED_ALLOW_EXISTING=1 only if you intentionally want to update the demo rows in place.`,
    );
  }
  if (existingRows > 0) {
    console.log(
      `Existing data detected (${existingRows} rows); SEED_ALLOW_EXISTING=1 is set, updating demo rows in place.`,
    );
  }

  const summary: SeedSummary = {
    staffCreated: 0,
    staffUpdated: 0,
    roomTypes: 0,
    rooms: 0,
    baseRates: 0,
    offers: 0,
    rateRules: 0,
    settings: 0,
    photos: 0,
  };

  // -------------------------------------------------------------------------
  // Staff accounts
  // -------------------------------------------------------------------------
  const admin = await upsertStaff({
    name: seedEnv.SEED_ADMIN_NAME,
    email: seedEnv.SEED_ADMIN_EMAIL,
    password: seedEnv.SEED_ADMIN_PASSWORD,
    role: "admin",
  });
  const receptionist = await upsertStaff({
    name: seedEnv.SEED_RECEPTION_NAME,
    email: seedEnv.SEED_RECEPTION_EMAIL,
    password: seedEnv.SEED_RECEPTION_PASSWORD,
    role: "receptionist",
  });
  for (const staff of [admin, receptionist]) {
    if (staff.created) summary.staffCreated += 1;
    else summary.staffUpdated += 1;
  }

  // -------------------------------------------------------------------------
  // Room types, rooms and occupancy-based base rate matrices
  // -------------------------------------------------------------------------
  const roomTypeIdBySlug = new Map<string, string>();

  for (const seedType of roomTypeSeeds) {
    assertCompleteMatrix(seedType.slug, seedType.baseRatesMinor, seedType.maxGuests);

    const [existingType] = await db
      .select({ id: schema.roomTypes.id })
      .from(schema.roomTypes)
      .where(eq(schema.roomTypes.slug, seedType.slug))
      .limit(1);

    let roomTypeId: string;
    if (existingType) {
      roomTypeId = existingType.id;
      await db
        .update(schema.roomTypes)
        .set({
          name: seedType.name,
          description: seedType.description,
          maxGuests: seedType.maxGuests,
          amenities: seedType.amenities,
          active: true,
          sortOrder: seedType.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(schema.roomTypes.id, roomTypeId));
    } else {
      roomTypeId = crypto.randomUUID();
      await db.insert(schema.roomTypes).values({
        id: roomTypeId,
        slug: seedType.slug,
        name: seedType.name,
        description: seedType.description,
        maxGuests: seedType.maxGuests,
        amenities: seedType.amenities,
        active: true,
        sortOrder: seedType.sortOrder,
      });
    }
    roomTypeIdBySlug.set(seedType.slug, roomTypeId);
    summary.roomTypes += 1;

    for (const label of seedType.roomLabels) {
      const [existingRoom] = await db
        .select({ id: schema.rooms.id })
        .from(schema.rooms)
        .where(eq(schema.rooms.label, label))
        .limit(1);

      if (existingRoom) {
        await db
          .update(schema.rooms)
          .set({ roomTypeId, active: true, updatedAt: new Date() })
          .where(eq(schema.rooms.id, existingRoom.id));
      } else {
        await db.insert(schema.rooms).values({ roomTypeId, label, active: true });
      }
      summary.rooms += 1;
    }

    for (let guestCount = 1; guestCount <= seedType.maxGuests; guestCount += 1) {
      await db
        .insert(schema.roomTypeBaseRates)
        .values({
          roomTypeId,
          guestCount,
          nightlyRateMinor: seedType.baseRatesMinor[guestCount],
        })
        .onDuplicateKeyUpdate({
          set: {
            nightlyRateMinor: seedType.baseRatesMinor[guestCount],
            updatedAt: new Date(),
          },
        });
      summary.baseRates += 1;
    }
  }

  // -------------------------------------------------------------------------
  // Room photography (idempotent; also available alone via db:seed:photos)
  // -------------------------------------------------------------------------
  const photoSummary = await seedRoomPhotos(roomTypeIdBySlug);
  summary.photos = photoSummary.photos;

  // -------------------------------------------------------------------------
  // Example seasonal rate rule (non-overlapping date-range override matrix)
  // -------------------------------------------------------------------------
  for (const rule of demoRateRules) {
    const roomTypeId = roomTypeIdBySlug.get(rule.roomTypeSlug);
    if (!roomTypeId) {
      throw new Error(`Rate rule "${rule.label}" references unknown room type "${rule.roomTypeSlug}".`);
    }
    const seedType = roomTypeSeeds.find((candidate) => candidate.slug === rule.roomTypeSlug);
    if (!seedType) {
      throw new Error(`Unknown room type "${rule.roomTypeSlug}".`);
    }
    assertCompleteMatrix(`rate rule "${rule.label}"`, rule.ratesMinor, seedType.maxGuests);

    const [existingRule] = await db
      .select({ id: schema.rateRules.id })
      .from(schema.rateRules)
      .where(
        and(
          eq(schema.rateRules.roomTypeId, roomTypeId),
          eq(schema.rateRules.label, rule.label),
        ),
      )
      .limit(1);

    await db.transaction(async (tx) => {
      let ruleId: string;
      if (existingRule) {
        ruleId = existingRule.id;
        await tx
          .update(schema.rateRules)
          .set({
            startDate: rule.startDate,
            endDate: rule.endDate,
            createdByUserId: admin.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.rateRules.id, ruleId));
        await tx.delete(schema.rateRuleRates).where(eq(schema.rateRuleRates.rateRuleId, ruleId));
      } else {
        ruleId = crypto.randomUUID();
        await tx.insert(schema.rateRules).values({
          id: ruleId,
          roomTypeId,
          label: rule.label,
          startDate: rule.startDate,
          endDate: rule.endDate,
          createdByUserId: admin.id,
        });
      }

      await tx.insert(schema.rateRuleRates).values(
        Object.entries(rule.ratesMinor).map(([guestCount, nightlyRateMinor]) => ({
          rateRuleId: ruleId,
          guestCount: Number(guestCount),
          nightlyRateMinor,
        })),
      );
    });

    summary.rateRules += 1;
  }

  // -------------------------------------------------------------------------
  // Example offer (single best percentage offer; never stacked)
  // -------------------------------------------------------------------------
  for (const offer of demoOffers) {
    const [existingOffer] = await db
      .select({ id: schema.offers.id })
      .from(schema.offers)
      .where(eq(schema.offers.name, offer.name))
      .limit(1);

    const offerRoomTypeIds = offer.roomTypeSlugs.map((slug) => {
      const id = roomTypeIdBySlug.get(slug);
      if (!id) {
        throw new Error(`Offer "${offer.name}" references unknown room type "${slug}".`);
      }
      return id;
    });

    await db.transaction(async (tx) => {
      let offerId: string;
      if (existingOffer) {
        offerId = existingOffer.id;
        await tx
          .update(schema.offers)
          .set({
            description: offer.description,
            discountPercent: offer.discountPercent,
            minNights: offer.minNights,
            validFrom: offer.validFrom,
            validTo: offer.validTo,
            active: offer.active,
            updatedAt: new Date(),
          })
          .where(eq(schema.offers.id, offerId));
        await tx.delete(schema.offerRoomTypes).where(eq(schema.offerRoomTypes.offerId, offerId));
      } else {
        offerId = crypto.randomUUID();
        await tx.insert(schema.offers).values({
          id: offerId,
          name: offer.name,
          description: offer.description,
          discountPercent: offer.discountPercent,
          minNights: offer.minNights,
          validFrom: offer.validFrom,
          validTo: offer.validTo,
          active: offer.active,
        });
      }

      await tx
        .insert(schema.offerRoomTypes)
        .values(offerRoomTypeIds.map((roomTypeId) => ({ offerId, roomTypeId })));
    });

    summary.offers += 1;
  }

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------
  const settingRows: Array<{ key: string; value: Record<string, unknown> }> = [
    { key: SETTING_KEYS.booking, value: { ...DEFAULT_BOOKING_SETTINGS } },
    { key: SETTING_KEYS.cancellationPolicy, value: { ...DEFAULT_CANCELLATION_POLICY } },
  ];

  for (const row of settingRows) {
    await db
      .insert(schema.settings)
      .values({
        key: row.key,
        value: row.value,
        updatedByUserId: admin.id,
      })
      .onDuplicateKeyUpdate({
        set: {
          value: row.value,
          updatedByUserId: admin.id,
          updatedAt: new Date(),
        },
      });
    summary.settings += 1;
  }

  console.log("Maison Étoile seed complete.");
  console.log(`  Staff accounts : ${summary.staffCreated} created, ${summary.staffUpdated} updated`);
  console.log(`  Room types     : ${summary.roomTypes}`);
  console.log(`  Rooms          : ${summary.rooms} (expected ${totalRoomCount})`);
  console.log(`  Room photos    : ${summary.photos}`);
  console.log(`  Base rates     : ${summary.baseRates}`);
  console.log(`  Rate rules     : ${summary.rateRules}`);
  console.log(`  Offers         : ${summary.offers}`);
  console.log(`  Settings       : ${summary.settings}`);
  console.log("");
  console.log("Demo staff sign-in (local only):");
  console.log(`  Administrator : ${seedEnv.SEED_ADMIN_EMAIL}`);
  console.log(`  Receptionist  : ${seedEnv.SEED_RECEPTION_EMAIL}`);
}

seed()
  .catch((error: unknown) => {
    const code = (error as { code?: string }).code;
    if (code) {
      console.error(`Seed failed (${code}).`);
      if (code === "ENOTFOUND") {
        console.error(
          "Railway *.railway.internal hostnames only resolve inside Railway. From this machine use MYSQL_PUBLIC_URL as DATABASE_URL.",
        );
      }
    } else {
      console.error(error instanceof Error ? `Seed failed: ${error.message}` : "Seed failed.");
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
