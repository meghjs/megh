import { describe, expect, it } from "vitest";
import { addBusinessDays, format as fnsFormat, nextFriday } from "date-fns";
import { DateHelper, FluentDate, FormattedDate } from "./date";

// Local dates, so the tests pass in any time zone.
const local = (
  y: number,
  m: number,
  d: number,
  h = 0,
  min = 0,
  s = 0,
  ms = 0,
) => new Date(y, m - 1, d, h, min, s, ms);

describe("DateHelper input and output", () => {
  it("starts from now, a Date, a timestamp or ISO text", () => {
    const before = Date.now();
    expect(DateHelper().asTimestamp()).toBeGreaterThanOrEqual(before);
    const d = local(2026, 3, 15, 10, 30);
    expect(DateHelper(d).asDate()).toEqual(d);
    expect(DateHelper(d.getTime()).asDate()).toEqual(d);
    expect(DateHelper("2026-03-15T10:30:00.000Z").asIso()).toBe(
      "2026-03-15T10:30:00.000Z",
    );
    expect(DateHelper(DateHelper(d)).asDate()).toEqual(d);
  });

  it("returns a new Date from asDate", () => {
    const chain = DateHelper(local(2026, 1, 1));
    const out = chain.asDate();
    out.setFullYear(1999);
    expect(chain.year).toBe(2026);
  });

  it("reports invalid input", () => {
    expect(DateHelper("not a date").isValid()).toBe(false);
    expect(DateHelper.isValid("2026-01-01")).toBe(true);
  });

  it("gives its parts", () => {
    const d = DateHelper(local(2024, 2, 10, 14, 5, 9));
    expect([
      d.year,
      d.month,
      d.day,
      d.hour,
      d.minute,
      d.second,
      d.weekday,
    ]).toEqual([2024, 2, 10, 14, 5, 9, 6]);
    expect(d.daysInMonth).toBe(29);
    expect(d.isLeapYear()).toBe(true);
  });
});

describe("DateHelper format", () => {
  const d = local(2026, 3, 5, 14, 7, 9, 45);

  it("formats tokens", () => {
    expect(DateHelper(d).format("YYYY-MM-DD HH:mm:ss.SSS").asString()).toBe(
      "2026-03-05 14:07:09.045",
    );
    expect(DateHelper(d).format("D/M/YY h:m:s A").asString()).toBe(
      "5/3/26 2:7:9 PM",
    );
    expect(DateHelper(d).format("dddd, MMMM D").asString()).toBe(
      "Thursday, March 5",
    );
    expect(DateHelper(d).format("ddd MMM").asString()).toBe("Thu Mar");
    expect(DateHelper(d).format("[Today is] DD [at] hh:mm a").asString()).toBe(
      "Today is 05 at 02:07 pm",
    );
  });

  it("uses a locale for names", () => {
    expect(DateHelper(d).format("MMMM", { locale: "fr" }).asString()).toBe(
      "mars",
    );
  });

  it("prints the offset", () => {
    expect(DateHelper(d).format("Z").asString()).toMatch(/^[+-]\d{2}:\d{2}$/);
    expect(DateHelper(d).format("ZZ").asString()).toMatch(/^[+-]\d{4}$/);
  });

  it("returns formatted text that can go back to the date", () => {
    const f = DateHelper(d).format("YYYY");
    expect(f).toBeInstanceOf(FormattedDate);
    expect(`${f}`).toBe("2026");
    expect(f.asDate()).toEqual(d);
    expect(DateHelper.format(d, "MM/DD")).toBe("03/05");
  });
});

describe("DateHelper parse", () => {
  it("reads a pattern as local time", () => {
    expect(
      DateHelper.parse("15/03/2026 09:05", "DD/MM/YYYY HH:mm").asDate(),
    ).toEqual(local(2026, 3, 15, 9, 5));
    expect(
      DateHelper.parse("3/7/26 2:30 PM", "M/D/YY h:mm A").asDate(),
    ).toEqual(local(2026, 3, 7, 14, 30));
    expect(
      DateHelper.parse("12:00 AM 2026-01-01", "hh:mm A YYYY-MM-DD").asDate(),
    ).toEqual(local(2026, 1, 1, 0, 0));
  });

  it("rejects text that doesn't match, or isn't a real date", () => {
    expect(() => DateHelper.parse("2026-03-15", "DD/MM/YYYY")).toThrow(
      /doesn't match/,
    );
    expect(() => DateHelper.parse("31/02/2026", "DD/MM/YYYY")).toThrow(
      /not a real date/,
    );
  });

  it("reads ISO text without a pattern", () => {
    expect(DateHelper.parse("2026-03-15T00:00:00Z").asIso()).toBe(
      "2026-03-15T00:00:00.000Z",
    );
  });
});

describe("DateHelper maths", () => {
  it("adds and subtracts", () => {
    const d = DateHelper(local(2026, 1, 31, 10));
    expect(d.addDays(1).asDate()).toEqual(local(2026, 2, 1, 10));
    expect(d.addHours(-11).asDate()).toEqual(local(2026, 1, 30, 23));
    expect(d.addWeeks(1).asDate()).toEqual(local(2026, 2, 7, 10));
    expect(d.subYears(1).asDate()).toEqual(local(2025, 1, 31, 10));
    expect(d.add(90, "minute").asDate()).toEqual(local(2026, 1, 31, 11, 30));
  });

  it("clamps the day when adding months", () => {
    expect(
      DateHelper(local(2026, 1, 31))
        .addMonths(1)
        .asDate(),
    ).toEqual(local(2026, 2, 28));
    expect(
      DateHelper(local(2024, 1, 31))
        .addMonths(1)
        .asDate(),
    ).toEqual(local(2024, 2, 29));
    expect(
      DateHelper(local(2024, 2, 29))
        .addYears(1)
        .asDate(),
    ).toEqual(local(2025, 2, 28));
    expect(
      DateHelper(local(2026, 3, 31))
        .subMonths(1)
        .asDate(),
    ).toEqual(local(2026, 2, 28));
  });

  it("never changes the date it came from", () => {
    const d = DateHelper(local(2026, 1, 1));
    d.addDays(5);
    d.startOfMonth();
    expect(d.asDate()).toEqual(local(2026, 1, 1));
  });

  it("finds starts and ends", () => {
    const d = DateHelper(local(2026, 3, 18, 15, 45, 10)); // a Wednesday
    expect(d.startOfDay().asDate()).toEqual(local(2026, 3, 18));
    expect(d.endOfDay().asDate()).toEqual(local(2026, 3, 18, 23, 59, 59, 999));
    expect(d.startOfWeek().asDate()).toEqual(local(2026, 3, 15));
    expect(d.startOfWeek({ weekStartsOn: 1 }).asDate()).toEqual(
      local(2026, 3, 16),
    );
    expect(d.endOfWeek({ weekStartsOn: 1 }).asDate()).toEqual(
      local(2026, 3, 22, 23, 59, 59, 999),
    );
    expect(d.startOfMonth().asDate()).toEqual(local(2026, 3, 1));
    expect(d.endOfMonth().asDate()).toEqual(
      local(2026, 3, 31, 23, 59, 59, 999),
    );
    expect(d.startOfYear().asDate()).toEqual(local(2026, 1, 1));
    expect(d.startOf("hour").asDate()).toEqual(local(2026, 3, 18, 15));
  });

  it("sets parts", () => {
    expect(
      DateHelper(local(2026, 3, 18, 15))
        .set({ month: 12, day: 25, hour: 8 })
        .asDate(),
    ).toEqual(local(2026, 12, 25, 8));
  });
});

describe("DateHelper comparing", () => {
  const a = local(2026, 3, 10, 12);
  const b = local(2026, 3, 12, 9);

  it("compares", () => {
    expect(DateHelper(a).isBefore(b)).toBe(true);
    expect(DateHelper(a).isAfter(b)).toBe(false);
    expect(DateHelper(a).isSame(local(2026, 3, 10, 23), "day")).toBe(true);
    expect(DateHelper(a).isSame(b, "month")).toBe(true);
    expect(DateHelper(a).isSame(b)).toBe(false);
    expect(DateHelper(local(2026, 3, 11)).isBetween(a, b)).toBe(true);
    expect(DateHelper(local(2026, 3, 14)).isWeekend()).toBe(true);
    expect(DateHelper().isToday()).toBe(true);
    expect(DateHelper().subDays(1).isPast()).toBe(true);
  });

  it("diffs in whole units", () => {
    expect(DateHelper(b).diff(a, "day")).toBe(1); // 1 day 21 hours
    expect(DateHelper(a).diff(b, "day")).toBe(-1);
    expect(DateHelper(b).diff(a, "hour")).toBe(45);
    expect(
      DateHelper(local(2026, 3, 31)).diff(local(2026, 1, 31), "month"),
    ).toBe(2);
    expect(
      DateHelper(local(2026, 3, 30)).diff(local(2026, 1, 31), "month"),
    ).toBe(1);
    expect(
      DateHelper(local(2026, 1, 31)).diff(local(2026, 3, 31), "month"),
    ).toBe(-2);
    expect(DateHelper(local(2026, 6, 1)).diff(local(2024, 6, 2), "year")).toBe(
      1,
    );
    expect(DateHelper.diff(local(2026, 3, 29), local(2026, 3, 1), "week")).toBe(
      4,
    );
  });

  it("says how long ago", () => {
    const now = local(2026, 3, 10, 12);
    expect(DateHelper(local(2026, 3, 7, 12)).fromNow({ to: now })).toBe(
      "3 days ago",
    );
    expect(DateHelper(local(2026, 3, 10, 14)).fromNow({ to: now })).toBe(
      "in 2 hours",
    );
    expect(DateHelper(local(2026, 3, 9, 12)).fromNow({ to: now })).toBe(
      "yesterday",
    );
    expect(DateHelper(now).fromNow({ to: now })).toBe("now");
  });

  it("finds the earliest and latest", () => {
    expect(DateHelper.min(b, a).asDate()).toEqual(a);
    expect(DateHelper.max(b, a).asDate()).toEqual(b);
  });
});

describe("DateHelper with date-fns", () => {
  it("adds business days", () => {
    const friday = local(2026, 3, 13);
    expect(DateHelper(friday).addBusinessDays(1).asDate()).toEqual(
      local(2026, 3, 16),
    );
    expect(
      DateHelper(local(2026, 3, 16))
        .subBusinessDays(1)
        .asDate(),
    ).toEqual(friday);
    expect(DateHelper(friday).businessDaysUntil(local(2026, 3, 20))).toBe(5);
  });

  it("runs any date-fns function with fns()", () => {
    const d = DateHelper(local(2026, 3, 10)).fns(nextFriday);
    expect(d).toBeInstanceOf(FluentDate);
    expect(d.asDate()).toEqual(local(2026, 3, 13));
    expect(
      DateHelper(local(2026, 3, 10))
        .fns(addBusinessDays, 3)
        .asDate(),
    ).toEqual(local(2026, 3, 13));
    expect(DateHelper(local(2026, 3, 10)).fns(fnsFormat, "yyyy/MM/dd")).toBe(
      "2026/03/10",
    );
  });

  it("works in a time zone", () => {
    const instant = "2026-03-15T03:30:00.000Z";
    const ny = DateHelper(instant).inTimezone("America/New_York");
    expect(ny.timeZone).toBe("America/New_York");
    expect(ny.format("YYYY-MM-DD HH:mm Z").asString()).toBe(
      "2026-03-14 23:30 -04:00",
    );
    expect(ny.startOfDay().asIso()).toBe("2026-03-14T04:00:00.000Z");
    expect(DateHelper(instant).utc().format("HH:mm").asString()).toBe("03:30");
    expect(
      DateHelper(instant).inTimezone("Asia/Dhaka").format("HH:mm Z").asString(),
    ).toBe("09:30 +06:00");
  });

  it("keeps the clock time across a DST change in its zone", () => {
    // DST starts in New York on 2026-03-08: 23 hours long.
    const ny = DateHelper("2026-03-07T17:00:00.000Z").inTimezone(
      "America/New_York",
    ); // 12:00 local
    expect(ny.addDays(1).format("YYYY-MM-DD HH:mm").asString()).toBe(
      "2026-03-08 12:00",
    );
    expect(ny.addDays(1).asIso()).toBe("2026-03-08T16:00:00.000Z");
    expect(ny.addHours(24).format("HH:mm").asString()).toBe("13:00");
  });

  it("keeps the zone through the chain and in asString", () => {
    const d = DateHelper("2026-03-15T03:30:00.000Z")
      .inTimezone("Asia/Dhaka")
      .addHours(1);
    expect(d.timeZone).toBe("Asia/Dhaka");
    expect(d.asString()).toBe("2026-03-15T10:30:00.000+06:00");
  });
});
