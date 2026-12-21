import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roomTypeSeeds } from "@/content/catalog";
import { roomPhotoGroups, roomPhotoId, roomPhotoSeeds } from "@/content/room-photos";

describe("room photo seed", () => {
  it("covers every seeded room type with multiple photos", () => {
    const roomSlugs = new Set(roomTypeSeeds.map((roomType) => roomType.slug));
    const photoSlugs = new Set(roomPhotoGroups.map((group) => group.roomTypeSlug));

    expect(photoSlugs).toEqual(roomSlugs);
    for (const group of roomPhotoGroups) {
      expect(group.photos.length, group.roomTypeSlug).toBeGreaterThanOrEqual(3);
    }
  });

  it("assigns deterministic ids, sequential ordering and unique local urls", () => {
    const ids = new Set<string>();
    const urls = new Set<string>();

    for (const group of roomPhotoGroups) {
      group.photos.forEach((photo, index) => {
        const sortOrder = index + 1;
        const seed = roomPhotoSeeds.find(
          (candidate) =>
            candidate.roomTypeSlug === group.roomTypeSlug && candidate.sortOrder === sortOrder,
        );
        expect(seed, `${group.roomTypeSlug} #${sortOrder}`).toBeDefined();
        if (!seed) return;

        expect(seed.id).toBe(roomPhotoId(group.roomTypeSlug, sortOrder));
        expect(seed.id.length).toBeLessThanOrEqual(36);
        expect(seed.url).toBe(`/images/rooms/${group.roomTypeSlug}/${photo.fileName}`);
        expect(seed.url.length).toBeLessThanOrEqual(1024);
        expect(seed.altText).toBe(photo.altText);
        expect(seed.altText.length).toBeGreaterThan(20);
        expect(seed.altText.length).toBeLessThanOrEqual(255);

        expect(ids.has(seed.id), seed.id).toBe(false);
        expect(urls.has(seed.url), seed.url).toBe(false);
        ids.add(seed.id);
        urls.add(seed.url);
      });
    }

    expect(ids.size).toBe(roomPhotoSeeds.length);
  });

  it("ships every referenced image as a non-empty local file", () => {
    for (const seed of roomPhotoSeeds) {
      const filePath = join(process.cwd(), "public", seed.url.replace(/^\//, ""));
      expect(existsSync(filePath), seed.url).toBe(true);
      expect(statSync(filePath).size, seed.url).toBeGreaterThan(10_000);
    }
  });
});
