import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export const GUEST_ACCESS_COOKIE_NAME = "me_guest_access";
export const GUEST_ACCESS_TTL_SECONDS = 7 * 24 * 60 * 60;

const TOKEN_VERSION = "v1";
const MAX_TOKEN_LENGTH = 2048;
const SIGNING_CONTEXT = "maison-etoile:guest-access:v1";

export type GuestAccessGrant = {
  reservationId: string;
  reference: string;
  issuedAt: number;
  expiresAt: number;
};

type GuestAccessTokenPayload = {
  v: 1;
  rid: string;
  ref: string;
  iat: number;
  exp: number;
};

type TokenOptions = {
  secret?: string;
  now?: Date;
};

function resolveSecret(secret?: string): string {
  const resolved = secret ?? env.BETTER_AUTH_SECRET;
  if (!resolved || resolved.length < 32) {
    throw new Error("Guest access signing requires a secret of at least 32 characters.");
  }
  return resolved;
}

function sign(versionAndPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${SIGNING_CONTEXT}.${versionAndPayload}`)
    .digest("base64url");
}

function isValidGrantShape(value: unknown): value is GuestAccessTokenPayload {
  if (!value || typeof value !== "object") {
    return false;
  }
  const payload = value as Record<string, unknown>;
  return (
    payload.v === 1 &&
    typeof payload.rid === "string" &&
    payload.rid.length > 0 &&
    payload.rid.length <= 36 &&
    typeof payload.ref === "string" &&
    payload.ref.length > 0 &&
    payload.ref.length <= 24 &&
    typeof payload.iat === "number" &&
    Number.isFinite(payload.iat) &&
    typeof payload.exp === "number" &&
    Number.isFinite(payload.exp)
  );
}

/**
 * Create a signed, expiring guest-access token for one reservation.
 *
 * The token is a bearer capability only for that reservation: it carries no
 * guest PII, is HMAC-SHA256 signed with the server secret, and is stored in an
 * HTTP-only cookie by the server-side wrapper. Contacts with the booking
 * kernel always re-check the reservation from the database.
 */
export function createGuestAccessToken(
  input: { reservationId: string; reference: string },
  options: TokenOptions & { ttlSeconds?: number } = {},
): string {
  const reservationId = input.reservationId?.trim();
  const reference = input.reference?.trim();
  if (!reservationId || reservationId.length > 36) {
    throw new Error("A valid reservation id is required for guest access.");
  }
  if (!reference || reference.length > 24) {
    throw new Error("A valid reservation reference is required for guest access.");
  }

  const nowMs = (options.now ?? new Date()).getTime();
  const ttlSeconds = options.ttlSeconds ?? GUEST_ACCESS_TTL_SECONDS;
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error("Guest access TTL must be a positive number of seconds.");
  }

  const payload: GuestAccessTokenPayload = {
    v: 1,
    rid: reservationId,
    ref: reference,
    iat: nowMs,
    exp: nowMs + Math.round(ttlSeconds * 1000),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const versionAndPayload = `${TOKEN_VERSION}.${encodedPayload}`;
  const signature = sign(versionAndPayload, resolveSecret(options.secret));

  return `${versionAndPayload}.${signature}`;
}

/**
 * Verify a guest-access token. Returns `null` for malformed, tampered,
 * wrongly-signed or expired tokens; callers must treat `null` as no access.
 */
export function verifyGuestAccessToken(
  token: string | null | undefined,
  options: TokenOptions = {},
): GuestAccessGrant | null {
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [version, encodedPayload, providedSignature] = parts;
  if (version !== TOKEN_VERSION || !encodedPayload || !providedSignature) {
    return null;
  }

  const versionAndPayload = `${version}.${encodedPayload}`;
  let expectedSignature: string;
  try {
    expectedSignature = sign(versionAndPayload, resolveSecret(options.secret));
  } catch {
    return null;
  }

  const providedBuffer = Buffer.from(providedSignature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!isValidGrantShape(decoded)) {
    return null;
  }

  const nowMs = (options.now ?? new Date()).getTime();
  if (decoded.exp <= nowMs || decoded.exp <= decoded.iat) {
    return null;
  }

  return {
    reservationId: decoded.rid,
    reference: decoded.ref,
    issuedAt: decoded.iat,
    expiresAt: decoded.exp,
  };
}

export function isGuestGrantForBooking(
  grant: GuestAccessGrant | null,
  booking: { reservationId: string; reference: string },
): boolean {
  return (
    !!grant &&
    grant.reservationId === booking.reservationId &&
    grant.reference === booking.reference
  );
}
