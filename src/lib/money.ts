const wholeNumber = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

const decimalNumber = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format an integer amount of piastres as an EGP display string.
 *
 * Money is stored in minor units everywhere in the app; this is presentation
 * only. Whole-pound amounts render without decimals ("EGP 6,200") and
 * fractional amounts render with two ("EGP 6,200.50").
 */
export function formatEgpFromMinor(amountMinor: number): string {
  if (!Number.isInteger(amountMinor)) {
    throw new RangeError("Money amounts must be integer minor units (piastres).");
  }

  const sign = amountMinor < 0 ? "-" : "";
  const absolute = Math.abs(amountMinor);
  const major = Math.floor(absolute / 100);
  const piastres = absolute % 100;

  if (piastres === 0) {
    return `${sign}EGP ${wholeNumber.format(major)}`;
  }

  return `${sign}EGP ${decimalNumber.format(absolute / 100)}`;
}

/**
 * Parse a major-unit EGP form value ("6200" or "6200.50") into integer
 * piastres. Returns null for invalid, negative or out-of-range values.
 */
export function parseEgpToMinor(value: string): number | null {
  const trimmed = value.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const major = Number(match[1]);
  const minorPart = Number((match[2] ?? "").padEnd(2, "0"));
  const minor = major * 100 + minorPart;
  if (!Number.isSafeInteger(minor) || minor > 2_147_483_647) {
    return null;
  }
  return minor;
}

/** Plain form-friendly EGP representation without separators or currency. */
export function formatEgpInputFromMinor(amountMinor: number): string {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    return "";
  }
  const major = Math.floor(amountMinor / 100);
  const piastres = amountMinor % 100;
  return piastres === 0 ? String(major) : `${major}.${String(piastres).padStart(2, "0")}`;
}
