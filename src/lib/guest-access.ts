import "server-only";

import { cookies } from "next/headers";
import { env } from "./env";
import {
  createGuestAccessToken,
  GUEST_ACCESS_COOKIE_NAME,
  GUEST_ACCESS_TTL_SECONDS,
  verifyGuestAccessToken,
  type GuestAccessGrant,
} from "@/modules/guest-access/token";

/**
 * Server-only cookie wrapper for the guest booking access token.
 *
 * Guests have no accounts. A successful hold, lookup or verified booking view
 * stores a signed token for that one reservation in an HTTP-only cookie. Every
 * booking page and mutation still re-verifies the token against the database
 * reservation before showing details or calling the booking kernel.
 */
export async function readGuestAccessGrant(options: { now?: Date } = {}): Promise<GuestAccessGrant | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(GUEST_ACCESS_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifyGuestAccessToken(token, {
    secret: env.BETTER_AUTH_SECRET,
    now: options.now,
  });
}

export async function grantGuestAccess(
  input: { reservationId: string; reference: string },
  options: { now?: Date } = {},
): Promise<void> {
  const token = createGuestAccessToken(input, {
    secret: env.BETTER_AUTH_SECRET,
    now: options.now,
  });
  const cookieStore = await cookies();
  cookieStore.set({
    name: GUEST_ACCESS_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_ACCESS_TTL_SECONDS,
  });
}
