"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "./auth";

/**
 * Browser client for staff authentication. It calls `/api/auth/*` on the
 * current origin, so the same client works on localhost `/staff` and on the
 * staff subdomain.
 */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});
