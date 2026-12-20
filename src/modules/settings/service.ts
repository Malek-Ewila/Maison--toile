import { eq } from "drizzle-orm";
import type { DbExecutor } from "@/db/executor";
import { settings } from "@/db/schema";
import { BookingSettingsError } from "@/modules/booking/errors";
import {
  bookingSettingsSchema,
  cancellationPolicySchema,
  SETTING_KEYS,
  type BookingSettings,
  type CancellationPolicy,
} from "./booking-policy";

async function readSetting(
  executor: DbExecutor,
  key: string,
): Promise<Record<string, unknown>> {
  const [row] = await executor
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1);

  if (!row) {
    throw new BookingSettingsError(`Required setting "${key}" is missing.`);
  }

  return row.value;
}

export async function getBookingSettings(executor: DbExecutor): Promise<BookingSettings> {
  const value = await readSetting(executor, SETTING_KEYS.booking);
  const parsed = bookingSettingsSchema.safeParse(value);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
      .join("; ");
    throw new BookingSettingsError(`Booking settings are invalid: ${details}`);
  }
  return parsed.data;
}

export async function getCancellationPolicy(
  executor: DbExecutor,
): Promise<CancellationPolicy> {
  const value = await readSetting(executor, SETTING_KEYS.cancellationPolicy);
  const parsed = cancellationPolicySchema.safeParse(value);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
      .join("; ");
    throw new BookingSettingsError(`Cancellation policy settings are invalid: ${details}`);
  }
  return parsed.data;
}
