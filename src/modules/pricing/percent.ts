/**
 * Percentage helpers using integer hundredths of a percent.
 *
 * 25% = 2,500; 12.5% = 1,250; 10.00% = 1,000. All money stays in integer
 * piastres. Rounding is half-up to the nearest piastre and never exceeds the
 * base amount.
 */
export const PERCENT_HUNDREDTHS_SCALE = 10_000;

export function parsePercentToHundredths(value: string | number): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError("Percentage must be a finite number.");
    }
    return Math.round(value * 100);
  }

  const trimmed = value.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid percentage value "${value}".`);
  }

  const whole = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  return whole * 100 + Number(fraction);
}

export function formatPercentHundredths(hundredths: number): string {
  if (!Number.isInteger(hundredths) || hundredths < 0) {
    throw new RangeError("Percentage hundredths must be a non-negative integer.");
  }
  const whole = Math.floor(hundredths / 100);
  const fraction = String(hundredths % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

export function percentOfMinor(amountMinor: number, percentHundredths: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError("Money amounts must be non-negative integer minor units.");
  }
  if (!Number.isInteger(percentHundredths) || percentHundredths < 0) {
    throw new RangeError("Percentage must be a non-negative integer of hundredths.");
  }

  const rounded = Math.floor(
    (amountMinor * percentHundredths + PERCENT_HUNDREDTHS_SCALE / 2) /
      PERCENT_HUNDREDTHS_SCALE,
  );
  return Math.min(amountMinor, rounded);
}
