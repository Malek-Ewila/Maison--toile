import { randomInt } from "node:crypto";

/**
 * High-entropy, human-readable reservation reference.
 *
 * 12 characters from a 32-symbol unambiguous alphabet = 60 bits of entropy,
 * formatted as ME-XXXX-XXXX-XXXX (17 characters, within the schema's 24-char
 * limit). Guest lookup will combine this reference with the matching email.
 */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY_LENGTH = 12;
const REFERENCE_PATTERN =
  /^ME-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/;

export function generateReservationReference(): string {
  let body = "";
  for (let index = 0; index < BODY_LENGTH; index += 1) {
    body += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return `ME-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export function isValidReservationReference(value: string): boolean {
  return REFERENCE_PATTERN.test(value);
}

/**
 * Guest-entered references are forgiving about case and stray whitespace, but
 * the stored/compared form is always the canonical uppercase `ME-...` string.
 */
export function normalizeReservationReference(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}
