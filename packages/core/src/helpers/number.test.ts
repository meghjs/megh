import { describe, expect, it } from "vitest";
import { NumberHelper } from "./number";

describe("NumberHelper", () => {
  it("rounds to a precision", () => {
    expect(NumberHelper.round(1.005, 2)).toBe(1.01);
    expect(NumberHelper.round(-1.5)).toBe(-2);
    expect(NumberHelper.floor(1.239, 2)).toBe(1.23);
    expect(NumberHelper.ceil(1.231, 2)).toBe(1.24);
    expect(NumberHelper.clamp(15, 0, 10)).toBe(10);
  });

  it("formats", () => {
    expect(
      NumberHelper.format(1234567.891, { locale: "en-US", decimals: 2 }),
    ).toBe("1,234,567.89");
    expect(NumberHelper.format(1234.5, { locale: "de-DE" })).toBe("1.234,5");
    expect(NumberHelper.currency(19.99, "USD", { locale: "en-US" })).toBe(
      "$19.99",
    );
    expect(NumberHelper.percent(0.256, { locale: "en-US" })).toBe("25.6%");
    expect(NumberHelper.percent(25, { locale: "en-US", fraction: false })).toBe(
      "25%",
    );
  });

  it("formats file sizes, abbreviations and ordinals", () => {
    expect(NumberHelper.fileSize(512)).toBe("512 B");
    expect(NumberHelper.fileSize(1536)).toBe("1.5 KB");
    expect(NumberHelper.fileSize(5 * 1024 ** 3)).toBe("5 GB");
    expect(NumberHelper.abbreviate(1200)).toBe("1.2K");
    expect(NumberHelper.abbreviate(3_400_000)).toBe("3.4M");
    expect(
      [1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(NumberHelper.ordinal),
    ).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "101st",
    ]);
  });

  it("parses text", () => {
    expect(NumberHelper.parse("1,234.5")).toBe(1234.5);
    expect(NumberHelper.parse("1.234,5", "de-DE")).toBe(1234.5);
    expect(NumberHelper.parse("-42")).toBe(-42);
    expect(NumberHelper.parse("12abc")).toBeNaN();
    expect(NumberHelper.parse("")).toBeNaN();
  });

  it("makes random integers in range", () => {
    for (let i = 0; i < 50; i++) {
      const n = NumberHelper.random(1, 3);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it("chains", () => {
    expect(NumberHelper(19.987).round(2).asNumber()).toBe(19.99);
    expect(
      NumberHelper(100)
        .multiply(1.15)
        .round(2)
        .currency("USD", { locale: "en-US" })
        .asString(),
    ).toBe("$115.00");
    expect(NumberHelper("1,500").divide(3).asNumber()).toBe(500);
    expect(NumberHelper(5).isBetween(1, 10)).toBe(true);
    expect(`${NumberHelper(2048).fileSize()}`).toBe("2 KB");
    expect(NumberHelper(3).add(2).valueOf() * 2).toBe(10);
  });
});
