import { z } from "zod";
import { isValidStayDate } from "./dates";
import { guestPaymentScenarios } from "./guest-flow-shared";
import { isValidReservationReference, normalizeReservationReference } from "./reference";
import { MAX_SEARCH_GUESTS } from "@/modules/storefront/search";

/**
 * Pure, server-side validation for Day 4 guest forms. These schemas check the
 * shape and normalization of form input only; availability, capacity, pricing,
 * hold expiry and reservation state always remain the booking kernel's job.
 */

const stayDateSchema = z
  .string()
  .trim()
  .refine(isValidStayDate, { error: "Enter a valid calendar date." });

export const guestHoldFormSchema = z
  .object({
    roomSlug: z.string().trim().min(1, { error: "Choose a room type." }).max(120),
    checkIn: stayDateSchema,
    checkOut: stayDateSchema,
    guests: z
      .string()
      .trim()
      .regex(/^\d+$/, { error: "Guests must be a whole number." })
      .transform((value) => Number(value))
      .pipe(
        z
          .number()
          .int()
          .min(1, { error: "Choose at least one guest." })
          .max(MAX_SEARCH_GUESTS, { error: `Choose up to ${MAX_SEARCH_GUESTS} guests.` }),
      ),
    guestName: z
      .string()
      .trim()
      .min(1, { error: "Enter the lead guest's full name." })
      .max(200, { error: "Guest name must be 200 characters or fewer." }),
    guestEmail: z
      .string()
      .trim()
      .max(254, { error: "Email must be 254 characters or fewer." })
      .pipe(z.email({ error: "Enter a valid email address." })),
    guestPhone: z
      .string()
      .trim()
      .min(5, { error: "Enter a phone number we can reach you on." })
      .max(32, { error: "Phone number must be 32 characters or fewer." })
      .regex(/^[+\d][\d\s().-]{4,31}$/, {
        error: "Enter a valid phone number using digits, spaces, +, - or parentheses.",
      }),
    specialRequests: z
      .string()
      .max(4000, { error: "Special requests must be 4000 characters or fewer." })
      .optional()
      .default(""),
  })
  .superRefine((value, ctx) => {
    if (value.checkOut <= value.checkIn) {
      ctx.addIssue({
        code: "custom",
        path: ["checkOut"],
        message: "Check-out must be after check-in.",
      });
    }
  });

export type GuestHoldFormData = {
  roomSlug: string;
  checkInDate: string;
  checkOutDate: string;
  guestCount: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string | null;
};

export type GuestHoldFormParseResult =
  | { ok: true; data: GuestHoldFormData }
  | {
      ok: false;
      fieldErrors: Record<string, string>;
      message: string;
      values: {
        guestName: string;
        guestEmail: string;
        guestPhone: string;
        specialRequests: string;
      };
    };

export function parseGuestHoldFormInput(raw: {
  roomSlug: string;
  checkIn: string;
  checkOut: string;
  guests: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string;
}): GuestHoldFormParseResult {
  const values = {
    guestName: raw.guestName,
    guestEmail: raw.guestEmail,
    guestPhone: raw.guestPhone,
    specialRequests: raw.specialRequests,
  };
  const parsed = guestHoldFormSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = typeof issue.path[0] === "string" ? issue.path[0] : "form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    const stayFieldError =
      fieldErrors.roomSlug ??
      fieldErrors.checkIn ??
      fieldErrors.checkOut ??
      fieldErrors.guests;
    return {
      ok: false,
      fieldErrors,
      message:
        stayFieldError ??
        (Object.keys(fieldErrors).length > 0
          ? "Please check the highlighted fields."
          : "Please check your details and try again."),
      values,
    };
  }

  const data = parsed.data;
  return {
    ok: true,
    data: {
      roomSlug: data.roomSlug,
      checkInDate: data.checkIn,
      checkOutDate: data.checkOut,
      guestCount: data.guests,
      guestName: data.guestName,
      guestEmail: data.guestEmail.toLowerCase(),
      guestPhone: data.guestPhone,
      specialRequests: data.specialRequests.trim() || null,
    },
  };
}

export const guestLookupFormSchema = z.object({
  reference: z
    .string()
    .trim()
    .min(1, { error: "Enter your reservation reference." })
    .max(40, { error: "That reference is too long." })
    .transform((value) => normalizeReservationReference(value))
    .refine(isValidReservationReference, {
      error: "Enter a reference in the format ME-XXXX-XXXX-XXXX.",
    }),
  email: z
    .string()
    .trim()
    .max(254, { error: "Email must be 254 characters or fewer." })
    .pipe(z.email({ error: "Enter the email address used to book." }))
    .transform((value) => value.toLowerCase()),
});

export type GuestLookupParseResult =
  | { ok: true; data: { reference: string; email: string } }
  | {
      ok: false;
      fieldErrors: Partial<Record<"reference" | "email", string>>;
      message: string;
      values: { reference: string; email: string };
    };

export function parseGuestLookupFormInput(raw: {
  reference: string;
  email: string;
}): GuestLookupParseResult {
  const values = { reference: raw.reference, email: raw.email };
  const parsed = guestLookupFormSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<"reference" | "email", string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "reference" || key === "email") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      fieldErrors,
      message: "Check the reference and email address, then try again.",
      values,
    };
  }
  return { ok: true, data: parsed.data };
}

export const guestPaymentScenarioSchema = z.enum(guestPaymentScenarios, {
  error: "Choose a demo payment outcome.",
});

export const guestPaymentAttemptTokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9-]{8,64}$/, { error: "Refresh the page and try the demo payment again." });

export const guestCancellationReasonSchema = z
  .string()
  .trim()
  .min(1, { error: "Please give a reason for your cancellation request." })
  .max(4000, { error: "Cancellation reason must be 4000 characters or fewer." });

export function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
