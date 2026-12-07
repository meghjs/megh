/**
 * Without date-fns installed, only the methods that need it fail, and they
 * say what to install.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../common/utils/optional-peer", () => ({
  requireOptional: (pkg: string, options: { install?: string[] } = {}) => {
    throw new Error(
      `[Megh] ${pkg} is not installed.\nRun: npm install ${(options.install ?? [pkg]).join(" ")}`,
    );
  },
}));

const { DateHelper } = await import("./date");

describe("DateHelper without date-fns", () => {
  it("does everything native", () => {
    expect(
      DateHelper(new Date(2026, 0, 31))
        .addMonths(1)
        .format("YYYY-MM-DD")
        .asString(),
    ).toBe("2026-02-28");
  });

  it("names the package to install", () => {
    expect(() => DateHelper().addBusinessDays(1)).toThrow(
      /date-fns is not installed\.\nRun: npm install date-fns/,
    );
    expect(() => DateHelper().inTimezone("UTC")).toThrow(
      /npm install date-fns @date-fns\/tz/,
    );
  });
});
