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
