import { describe, expect, it } from "vitest";
import {
  createGuestAccessToken,
  GUEST_ACCESS_TTL_SECONDS,
  isGuestGrantForBooking,
  verifyGuestAccessToken,
} from "@/modules/guest-access/token";
import {
  bookingStatusLabel,
  bookingStatusTone,
  classifyGuestPaymentOutcome,
  formatHoldRemaining,
  guestPaymentNoticeMessage,
} from "@/modules/booking/guest-flow-shared";
import {
  guestCancellationReasonSchema,
  guestPaymentAttemptTokenSchema,
  guestPaymentScenarioSchema,
  parseGuestHoldFormInput,
  parseGuestLookupFormInput,
  readFormString,
} from "@/modules/booking/guest-validation";
import { buildGuestPaymentIdempotencyKey } from "@/modules/payments/guest-checkout";
import { roomBookingHref } from "@/modules/storefront/search";

const SECRET = "test-secret-for-guest-access-token-0123456789";
const OTHER_SECRET = "another-test-secret-for-guest-access-9876543210";
const NOW = new Date("2026-12-20T10:00:00.000Z");

describe("guest access token", () => {
  const grantInput = {
    reservationId: "reservation-1234",
    reference: "ME-ABCD-EFGH-JKMN",
  };

  it("signs and verifies a capability for exactly one reservation", () => {
    const token = createGuestAccessToken(grantInput, { secret: SECRET, now: NOW });
    const grant = verifyGuestAccessToken(token, { secret: SECRET, now: NOW });

    expect(grant).toEqual({
      reservationId: grantInput.reservationId,
      reference: grantInput.reference,
      issuedAt: NOW.getTime(),
      expiresAt: NOW.getTime() + GUEST_ACCESS_TTL_SECONDS * 1000,
    });
    expect(isGuestGrantForBooking(grant, grantInput)).toBe(true);
    expect(
      isGuestGrantForBooking(grant, {
        reservationId: "reservation-other",
        reference: grantInput.reference,
      }),
    ).toBe(false);
    expect(
      isGuestGrantForBooking(grant, {
        reservationId: grantInput.reservationId,
        reference: "ME-ABCD-EFGH-JKMP",
      }),
    ).toBe(false);
    expect(isGuestGrantForBooking(null, grantInput)).toBe(false);
  });

  it("carries no guest PII in its payload", () => {
    const token = createGuestAccessToken(grantInput, { secret: SECRET, now: NOW });
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;

    expect(Object.keys(payload).sort()).toEqual(["exp", "iat", "ref", "rid", "v"]);
    expect(token).not.toContain("@");
    expect(token).not.toContain("Laila");
  });

  it("rejects tampered, malformed, wrongly signed and expired tokens", () => {
    const token = createGuestAccessToken(grantInput, { secret: SECRET, now: NOW });
    const [version, payload, signature] = token.split(".");

    const tamperedPayload = Buffer.from(
      JSON.stringify({ v: 1, rid: "other", ref: grantInput.reference, iat: NOW.getTime(), exp: NOW.getTime() + 1000 }),
      "utf8",
    ).toString("base64url");
    expect(
      verifyGuestAccessToken(`${version}.${tamperedPayload}.${signature}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toBeNull();

    const flippedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    expect(
      verifyGuestAccessToken(`${version}.${payload}.${flippedSignature}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toBeNull();

    expect(verifyGuestAccessToken("not-a-token", { secret: SECRET, now: NOW })).toBeNull();
    expect(verifyGuestAccessToken("", { secret: SECRET, now: NOW })).toBeNull();
    expect(verifyGuestAccessToken(null, { secret: SECRET, now: NOW })).toBeNull();

    expect(
      verifyGuestAccessToken(token, { secret: OTHER_SECRET, now: NOW }),
    ).toBeNull();

    const expiredAt = new Date(NOW.getTime() + GUEST_ACCESS_TTL_SECONDS * 1000 + 1);
    expect(verifyGuestAccessToken(token, { secret: SECRET, now: expiredAt })).toBeNull();

    const stillValidAt = new Date(NOW.getTime() + 60_000);
    expect(verifyGuestAccessToken(token, { secret: SECRET, now: stillValidAt })).not.toBeNull();
  });

  it("refuses invalid inputs when issuing a token", () => {
    expect(() =>
      createGuestAccessToken({ reservationId: "", reference: grantInput.reference }, { secret: SECRET }),
    ).toThrow();
    expect(() =>
      createGuestAccessToken({ reservationId: grantInput.reservationId, reference: "" }, { secret: SECRET }),
    ).toThrow();
    expect(() =>
      createGuestAccessToken(grantInput, { secret: SECRET, ttlSeconds: 0 }),
    ).toThrow();
    expect(() =>
      createGuestAccessToken(grantInput, { secret: "too-short", now: NOW }),
    ).toThrow();
  });

  it("honours a custom TTL", () => {
    const token = createGuestAccessToken(grantInput, {
      secret: SECRET,
      now: NOW,
      ttlSeconds: 60,
    });
    const grant = verifyGuestAccessToken(token, { secret: SECRET, now: NOW });
    expect(grant?.expiresAt).toBe(NOW.getTime() + 60_000);
    expect(
      verifyGuestAccessToken(token, { secret: SECRET, now: new Date(NOW.getTime() + 61_000) }),
    ).toBeNull();
  });
});

describe("guest hold form validation", () => {
  const validRaw = {
    roomSlug: "jasmine-classic",
    checkIn: "2099-05-10",
    checkOut: "2099-05-13",
    guests: "2",
    guestName: "  Laila Mansour  ",
    guestEmail: "  Laila@Example.TEST ",
    guestPhone: "+20 100 000 0000",
    specialRequests: "  High floor please  ",
  };

  it("normalizes guest input and trims optional requests", () => {
    const result = parseGuestHoldFormInput(validRaw);
    expect(result).toEqual({
      ok: true,
      data: {
        roomSlug: "jasmine-classic",
        checkInDate: "2099-05-10",
        checkOutDate: "2099-05-13",
        guestCount: 2,
        guestName: "Laila Mansour",
        guestEmail: "laila@example.test",
        guestPhone: "+20 100 000 0000",
        specialRequests: "High floor please",
      },
    });
  });

  it("turns blank optional requests into null", () => {
    const result = parseGuestHoldFormInput({ ...validRaw, specialRequests: "   " });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.specialRequests).toBeNull();
    }
  });

  it("reports field-level errors and preserves submitted guest values", () => {
    const result = parseGuestHoldFormInput({
      ...validRaw,
      guestName: "   ",
      guestEmail: "not-an-email",
      guestPhone: "abc",
      specialRequests: "Keep this",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.guestName).toMatch(/full name/i);
      expect(result.fieldErrors.guestEmail).toMatch(/valid email/i);
      expect(result.fieldErrors.guestPhone).toMatch(/phone number/i);
      expect(result.message).toBe("Please check the highlighted fields.");
      expect(result.values).toEqual({
        guestName: "   ",
        guestEmail: "not-an-email",
        guestPhone: "abc",
        specialRequests: "Keep this",
      });
    }
  });

  it("rejects invalid stay fields and surfaces them as the top-level message", () => {
    const badGuests = parseGuestHoldFormInput({ ...validRaw, guests: "13" });
    expect(badGuests.ok).toBe(false);
    if (!badGuests.ok) {
      expect(badGuests.fieldErrors.guests).toMatch(/up to 12 guests/i);
      expect(badGuests.message).toMatch(/up to 12 guests/i);
    }

    const badDates = parseGuestHoldFormInput({
      ...validRaw,
      checkOut: "2099-05-10",
    });
    expect(badDates.ok).toBe(false);
    if (!badDates.ok) {
      expect(badDates.fieldErrors.checkOut).toBe("Check-out must be after check-in.");
      expect(badDates.message).toBe("Check-out must be after check-in.");
    }

    const badRoom = parseGuestHoldFormInput({ ...validRaw, roomSlug: "  " });
    expect(badRoom.ok).toBe(false);
    if (!badRoom.ok) {
      expect(badRoom.message).toMatch(/room type/i);
    }
  });

  it("enforces the special-request length limit", () => {
    const result = parseGuestHoldFormInput({
      ...validRaw,
      specialRequests: "x".repeat(4001),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.specialRequests).toMatch(/4000/);
    }
  });
});

describe("guest lookup validation", () => {
  it("normalizes references and lowercases emails", () => {
    const result = parseGuestLookupFormInput({
      reference: " me-abcd-efgh-jkmn ",
      email: "  Guest@Example.TEST ",
    });
    expect(result).toEqual({
      ok: true,
      data: { reference: "ME-ABCD-EFGH-JKMN", email: "guest@example.test" },
    });
  });

  it("rejects malformed references and emails", () => {
    const result = parseGuestLookupFormInput({
      reference: "not-a-reference",
      email: "nope",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.reference).toMatch(/ME-XXXX-XXXX-XXXX/);
      expect(result.fieldErrors.email).toMatch(/valid|email address/i);
      expect(result.values).toEqual({ reference: "not-a-reference", email: "nope" });
    }
  });

  it("requires both values", () => {
    const result = parseGuestLookupFormInput({ reference: "", email: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.reference).toBeTruthy();
      expect(result.fieldErrors.email).toBeTruthy();
    }
  });
});

describe("guest payment and cancellation input schemas", () => {
  it("accepts only the known demo scenarios", () => {
    for (const scenario of ["succeed", "fail", "pending", "error"]) {
      expect(guestPaymentScenarioSchema.safeParse(scenario).success).toBe(true);
    }
    expect(guestPaymentScenarioSchema.safeParse("refund").success).toBe(false);
    expect(guestPaymentScenarioSchema.safeParse("").success).toBe(false);
  });

  it("requires a well-shaped payment attempt token", () => {
    expect(guestPaymentAttemptTokenSchema.safeParse("a1b2c3d4-e5f6-7890-abcd-ef1234567890").success).toBe(true);
    expect(guestPaymentAttemptTokenSchema.safeParse("short").success).toBe(false);
    expect(guestPaymentAttemptTokenSchema.safeParse("bad token with spaces").success).toBe(false);
    expect(guestPaymentAttemptTokenSchema.safeParse("x".repeat(65)).success).toBe(false);
  });

  it("requires a non-empty trimmed cancellation reason up to 4000 characters", () => {
    const ok = guestCancellationReasonSchema.safeParse("  Plans changed  ");
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data).toBe("Plans changed");
    }
    expect(guestCancellationReasonSchema.safeParse("   ").success).toBe(false);
    expect(guestCancellationReasonSchema.safeParse("x".repeat(4001)).success).toBe(false);
  });

  it("reads FormData fields safely", () => {
    const form = new FormData();
    form.set("name", "Laila");
    form.set("file", new Blob(["x"]));
    expect(readFormString(form, "name")).toBe("Laila");
    expect(readFormString(form, "file")).toBe("");
    expect(readFormString(form, "missing")).toBe("");
  });
});

describe("guest hold countdown and status helpers", () => {
  it("formats remaining hold time, rounding up partial seconds", () => {
    expect(formatHoldRemaining(0)).toBe("00:00");
    expect(formatHoldRemaining(-5000)).toBe("00:00");
    expect(formatHoldRemaining(900_000)).toBe("15:00");
    expect(formatHoldRemaining(899_001)).toBe("15:00");
    expect(formatHoldRemaining(899_000)).toBe("14:59");
    expect(formatHoldRemaining(3_661_000)).toBe("1:01:01");
  });

  it("labels reservation statuses", () => {
    expect(bookingStatusLabel("pending_payment")).toBe("Awaiting payment");
    expect(bookingStatusLabel("confirmed")).toBe("Confirmed");
    expect(bookingStatusLabel("expired")).toBe("Expired");
    expect(bookingStatusTone("confirmed")).toBe("sage");
    expect(bookingStatusTone("pending_payment")).toBe("brass");
    expect(bookingStatusTone("expired")).toBe("terracotta");
  });
});

describe("guest payment outcome classification", () => {
  it("treats only succeeded payment plus confirmed reservation as confirmation", () => {
    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "succeeded",
        reservationStatus: "confirmed",
        failureReason: null,
      }),
    ).toBe("confirmed");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "succeeded",
        reservationStatus: "pending_payment",
        failureReason: null,
      }),
    ).not.toBe("confirmed");
  });

  it("maps failed, pending and exception outcomes to guest-facing states", () => {
    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "failed",
        reservationStatus: "pending_payment",
        failureReason: "Demo payment was declined.",
      }),
    ).toBe("failed");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "pending",
        reservationStatus: "pending_payment",
        failureReason: null,
      }),
    ).toBe("pending");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "exception",
        reservationStatus: "expired",
        failureReason: "Payment succeeded after the hold expired; the reservation was not confirmed.",
      }),
    ).toBe("late_expiry");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "exception",
        reservationStatus: "confirmed",
        failureReason: "Payment succeeded but the reservation is no longer awaiting payment.",
      }),
    ).toBe("already_confirmed");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "exception",
        reservationStatus: "pending_payment",
        failureReason: "Payment succeeded but room-night ownership had been lost; the reservation was not confirmed.",
      }),
    ).toBe("ownership_lost");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "exception",
        reservationStatus: "pending_payment",
        failureReason: "Payment provider error: Demo payment provider error.",
      }),
    ).toBe("provider_error");

    expect(
      classifyGuestPaymentOutcome({
        paymentStatus: "exception",
        reservationStatus: "pending_payment",
        failureReason: "Something unexpected",
      }),
    ).toBe("exception");
  });

  it("explains each non-confirming outcome without claiming a real charge", () => {
    const messages = {
      failed: guestPaymentNoticeMessage("failed", "Demo payment was declined."),
      pending: guestPaymentNoticeMessage("pending"),
      late_expiry: guestPaymentNoticeMessage("late_expiry"),
      already_confirmed: guestPaymentNoticeMessage("already_confirmed"),
      ownership_lost: guestPaymentNoticeMessage("ownership_lost"),
      provider_error: guestPaymentNoticeMessage("provider_error"),
      exception: guestPaymentNoticeMessage("exception"),
    };

    expect(messages.failed).toContain("Demo payment was declined.");
    expect(messages.failed).toMatch(/hold is still active/i);
    expect(messages.pending).toMatch(/pending/i);
    expect(messages.pending).toMatch(/No real payment was taken/i);
    expect(messages.late_expiry).toMatch(/hold expired/i);
    expect(messages.late_expiry).toMatch(/released/i);
    expect(messages.already_confirmed).toMatch(/already confirmed/i);
    expect(messages.ownership_lost).toMatch(/not confirmed/i);
    expect(messages.provider_error).toMatch(/hold is still active/i);
    expect(messages.exception).toMatch(/not confirmed/i);
  });

  it("builds deterministic checkout idempotency keys scoped to reservation and attempt", () => {
    const key = buildGuestPaymentIdempotencyKey("res-1", "attempt-12345678");
    expect(key).toBe("guest_deposit_res-1_attempt-12345678");
    expect(buildGuestPaymentIdempotencyKey("res-1", "attempt-12345678")).toBe(key);
    expect(buildGuestPaymentIdempotencyKey("res-1", "attempt-87654321")).not.toBe(key);
    expect(() => buildGuestPaymentIdempotencyKey("r".repeat(36), "a".repeat(80))).toThrow();
  });
});

describe("roomBookingHref", () => {
  it("preserves the stay query on booking links", () => {
    expect(roomBookingHref("courtyard-suite")).toBe("/rooms/courtyard-suite/book");
    expect(
      roomBookingHref("courtyard-suite", {
        checkInDate: "2026-12-20",
        checkOutDate: "2026-12-23",
        guestCount: 2,
      }),
    ).toBe("/rooms/courtyard-suite/book?checkIn=2026-12-20&checkOut=2026-12-23&guests=2");
  });
});
