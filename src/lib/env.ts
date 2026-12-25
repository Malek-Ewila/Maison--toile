import { z } from "zod";

/**
 * Server-side environment validation.
 *
 * `.env` is loaded by Next.js at runtime and by `dotenv/config` in the
 * standalone scripts (drizzle.config.ts, scripts/seed.ts).
 */
const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((value) => value.startsWith("mysql://"), {
      message: "DATABASE_URL must be a mysql:// connection string",
    }),
  DATABASE_SSL_CA: z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed.replace(/\\n/g, "\n") : undefined;
    })
    .refine((value) => value === undefined || value.includes("BEGIN CERTIFICATE"), {
      message: "DATABASE_SSL_CA must contain a PEM-encoded CA certificate",
    }),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be a valid URL"),
  NEXT_PUBLIC_APP_URL: z.url("NEXT_PUBLIC_APP_URL must be a valid URL"),
  NEXT_PUBLIC_STAFF_URL: z.url("NEXT_PUBLIC_STAFF_URL must be a valid URL"),
  STAFF_HOST: z.string().min(1).default("staff.localhost"),
  BETTER_AUTH_TRUSTED_ORIGINS: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .refine(
      (origins) =>
        origins.every((origin) => {
          if (!z.url().safeParse(origin).success) return false;
          const { protocol } = new URL(origin);
          return protocol === "http:" || protocol === "https:";
        }),
      {
        message:
          "BETTER_AUTH_TRUSTED_ORIGINS must be a comma-separated list of http(s) origins",
      },
    )
    .transform((origins) => origins.map((origin) => new URL(origin).origin)),
});

const parsed = serverEnvSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  throw new Error(`Invalid environment configuration:\n${details}`);
}

const data = parsed.data;

/** In development, also trust the localhost / 127.0.0.1 spelling of each origin. */
function withLocalAlternates(origin: string): string[] {
  const url = new URL(origin);
  const host = url.hostname;
  const alternateHost =
    host === "localhost" ? "127.0.0.1" : host === "127.0.0.1" ? "localhost" : null;

  if (data.NODE_ENV === "production" || !alternateHost) {
    return [origin];
  }

  const alternate = new URL(origin);
  alternate.hostname = alternateHost;
  return [origin, alternate.origin];
}

export const env = {
  ...data,
  trustedOrigins: Array.from(
    new Set([
      ...withLocalAlternates(new URL(data.NEXT_PUBLIC_APP_URL).origin),
      ...withLocalAlternates(new URL(data.NEXT_PUBLIC_STAFF_URL).origin),
      ...withLocalAlternates(new URL(data.BETTER_AUTH_URL).origin),
      ...data.BETTER_AUTH_TRUSTED_ORIGINS,
    ]),
  ),
};
