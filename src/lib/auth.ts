import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { env } from "./env";

/**
 * Better Auth for Maison Étoile staff.
 *
 * - Only staff hold accounts. Public sign-up is disabled; accounts are
 *   provisioned by `npm run db:seed` (or by an administrator later).
 * - `role` and `active` are additional user fields. They are readable from the
 *   session (`input: false`) so a client request can never set or change them.
 * - Deactivated staff cannot start a new session: the `session.create.before`
 *   hook refuses to mint a session for an inactive user. Existing sessions are
 *   also rejected by `getStaffSession()` in `src/lib/staff-session.ts`.
 */
export const auth = betterAuth({
  appName: "Maison Étoile Staff",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.trustedOrigins,
  advanced: {
    cookiePrefix: "maison-etoile",
  },
  database: drizzleAdapter(db, {
    provider: "mysql",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "receptionist",
        input: false,
        returned: true,
      },
      active: {
        type: "boolean",
        required: true,
        defaultValue: true,
        input: false,
        returned: true,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 12,
    updateAge: 60 * 60,
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const [staff] = await db
            .select({ active: schema.user.active })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId))
            .limit(1);

          if (!staff?.active) {
            return false;
          }
        },
      },
    },
  },
  // `nextCookies` must be the last plugin so cookies set during Server Actions
  // are forwarded to the Next.js response.
  plugins: [nextCookies()],
});

export type Auth = typeof auth;
