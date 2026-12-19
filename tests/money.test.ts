import { describe, expect, it } from "vitest";
import { formatEgpFromMinor } from "@/lib/money";

describe("formatEgpFromMinor", () => {
  it("formats whole-pound amounts without decimals and with grouping", () => {
    expect(formatEgpFromMinor(0)).toBe("EGP 0");
    expect(formatEgpFromMinor(620_000)).toBe("EGP 6,200");
    expect(formatEgpFromMinor(1_150_000)).toBe("EGP 11,500");
  });

  it("formats fractional amounts with two decimal places", () => {
    expect(formatEgpFromMinor(620_050)).toBe("EGP 6,200.50");
    expect(formatEgpFromMinor(1)).toBe("EGP 0.01");
  });

  it("keeps the sign in front of the currency label", () => {
    expect(formatEgpFromMinor(-125_000)).toBe("-EGP 1,250");
    expect(formatEgpFromMinor(-125_050)).toBe("-EGP 1,250.50");
  });

  it("rejects non-integer minor units", () => {
    expect(() => formatEgpFromMinor(6200.5)).toThrow(RangeError);
    expect(() => formatEgpFromMinor(Number.NaN)).toThrow(RangeError);
  });
});
