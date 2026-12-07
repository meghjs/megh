/**
 * DateHelper: date utilities as a facade and as a chain, on native `Date`
 * and `Intl`.
 *
 *   DateHelper().addDays(3).startOfDay().format("YYYY-MM-DD").asString()
 *   DateHelper.format(order.createdAt, "DD MMM YYYY, HH:mm")
 *
 * Every step returns a new date; the one you started from never changes.
 *
 * Advanced: with `date-fns` (and `@date-fns/tz`) installed,
 * `addBusinessDays()`, `inTimezone()` and `fns(anyDateFnsFunction, ...args)`
 * are available. Without them, only those methods throw, saying what to install.
 */
import { requireOptional } from "../common/utils/optional-peer";

export type DateInput = Date | number | string | FluentDate;

export type DateUnit =
  | "millisecond"
  | "second"
  | "minute"
  | "hour"
  | "day"
  | "week"
  | "month"
  | "year";

export type DateFormatOptions = {
  /** Locale for month and weekday names, e.g. "bn" or "fr". Default "en". */
  locale?: string;
};

export type WeekOptions = {
  /** First day of the week: 0 = Sunday (default), 1 = Monday. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
};

const MS = {
  millisecond: 1,
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
} as const;

// ── Optional date-fns ────────────────────────────────────────────────────────

type TZDateLike = Date & { timeZone?: string };
type TzModule = { TZDate: new (time: number, timeZone: string) => TZDateLike };

const loadDateFns = () =>
  requireOptional<Record<string, (...args: any[]) => any>>("date-fns", {
    hint: "date-fns powers DateHelper's advanced methods (business days, fns()).",
  });
const loadTz = () =>
  requireOptional<TzModule>("@date-fns/tz", {
    install: ["date-fns", "@date-fns/tz"],
    hint: "@date-fns/tz powers DateHelper.inTimezone().",
  });

// ── Parsing ──────────────────────────────────────────────────────────────────

function toDate(input: DateInput | undefined, zone?: string): Date {
  if (input instanceof FluentDate) return input.asDate();
  const time =
    input === undefined
      ? Date.now()
      : input instanceof Date
        ? input.getTime()
        : typeof input === "number"
          ? input
          : new Date(input).getTime();
  return zone ? new (loadTz().TZDate)(time, zone) : new Date(time);
}

const PARSE_TOKENS: Record<
  string,
  { re: string; set: (p: ParsedParts, v: string) => void }
> = {
  YYYY: { re: "(\\d{4})", set: (p, v) => (p.year = +v) },
  YY: { re: "(\\d{2})", set: (p, v) => (p.year = 2000 + +v) },
  MM: { re: "(\\d{2})", set: (p, v) => (p.month = +v - 1) },
  M: { re: "(\\d{1,2})", set: (p, v) => (p.month = +v - 1) },
  DD: { re: "(\\d{2})", set: (p, v) => (p.day = +v) },
  D: { re: "(\\d{1,2})", set: (p, v) => (p.day = +v) },
  HH: { re: "(\\d{2})", set: (p, v) => (p.hour = +v) },
  H: { re: "(\\d{1,2})", set: (p, v) => (p.hour = +v) },
  hh: { re: "(\\d{2})", set: (p, v) => (p.hour = +v % 12) },
  h: { re: "(\\d{1,2})", set: (p, v) => (p.hour = +v % 12) },
  mm: { re: "(\\d{2})", set: (p, v) => (p.minute = +v) },
  m: { re: "(\\d{1,2})", set: (p, v) => (p.minute = +v) },
  ss: { re: "(\\d{2})", set: (p, v) => (p.second = +v) },
  s: { re: "(\\d{1,2})", set: (p, v) => (p.second = +v) },
  SSS: { re: "(\\d{3})", set: (p, v) => (p.ms = +v) },
  A: { re: "(AM|PM)", set: (p, v) => (p.pm = v.toUpperCase() === "PM") },
  a: { re: "(am|pm)", set: (p, v) => (p.pm = v.toLowerCase() === "pm") },
};
type ParsedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
  pm?: boolean;
};

const TOKEN =
  /\[([^\]]*)\]|YYYY|YY|SSS|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|A|a|ZZ|Z/g;

/** A local date from `text` laid out as `pattern` (`"DD/MM/YYYY HH:mm"`). Throws when it doesn't match. */
function parseWith(text: string, pattern: string): Date {
  const setters: ((p: ParsedParts, v: string) => void)[] = [];
  let re = "";
  let last = 0;
  for (const m of pattern.matchAll(TOKEN)) {
    re += escapeRegExp(pattern.slice(last, m.index));
    last = m.index! + m[0].length;
    if (m[1] !== undefined) {
      re += escapeRegExp(m[1]);
      continue;
    }
    const token = PARSE_TOKENS[m[0]];
    if (!token)
      throw new Error(
        `[Megh] DateHelper.parse() can't read the "${m[0]}" token.`,
      );
    re += token.re;
    setters.push(token.set);
  }
  re += escapeRegExp(pattern.slice(last));
  const match = new RegExp(`^${re}$`, "i").exec(text.trim());
  if (!match)
    throw new Error(
      `[Megh] "${text}" doesn't match the date format "${pattern}".`,
    );
  const p: ParsedParts = {
    year: new Date().getFullYear(),
    month: 0,
    day: 1,
    hour: 0,
    minute: 0,
    second: 0,
    ms: 0,
  };
  setters.forEach((set, i) => set(p, match[i + 1]));
  if (p.pm !== undefined) p.hour = (p.hour % 12) + (p.pm ? 12 : 0);
  const date = new Date(
    p.year,
    p.month,
    p.day,
    p.hour,
    p.minute,
    p.second,
    p.ms,
  );
  if (date.getMonth() !== p.month || date.getDate() !== p.day) {
    throw new Error(`[Megh] "${text}" is not a real date.`);
  }
  return date;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Formatting ───────────────────────────────────────────────────────────────

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, "0");

function names(
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions,
) {
  // A UTC date with the same calendar fields, so names follow the date's own
  // fields (which a TZDate reports in its zone).
  const utc = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12),
  );
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(utc);
}

function offset(date: Date, colon: boolean) {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  return `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}${colon ? ":" : ""}${pad(Math.abs(minutes) % 60)}`;
}

/**
 * Format with tokens: `YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm m ss s
 * SSS A a Z ZZ`. Text in `[brackets]` is printed as is.
 */
function format(date: Date, pattern: string, options: DateFormatOptions = {}) {
  const locale = options.locale ?? "en";
  const h = date.getHours();
  return pattern.replace(TOKEN, (token, literal: string | undefined) => {
    if (literal !== undefined) return literal;
    switch (token) {
      case "YYYY":
        return String(date.getFullYear()).padStart(4, "0");
      case "YY":
        return pad(date.getFullYear() % 100);
      case "MMMM":
        return names(date, locale, { month: "long" });
      case "MMM":
        return names(date, locale, { month: "short" });
      case "MM":
        return pad(date.getMonth() + 1);
      case "M":
        return String(date.getMonth() + 1);
      case "DD":
        return pad(date.getDate());
      case "D":
        return String(date.getDate());
      case "dddd":
        return names(date, locale, { weekday: "long" });
      case "ddd":
        return names(date, locale, { weekday: "short" });
      case "HH":
        return pad(h);
      case "H":
        return String(h);
      case "hh":
        return pad(h % 12 || 12);
      case "h":
        return String(h % 12 || 12);
      case "mm":
        return pad(date.getMinutes());
      case "m":
        return String(date.getMinutes());
      case "ss":
        return pad(date.getSeconds());
      case "s":
        return String(date.getSeconds());
      case "SSS":
        return pad(date.getMilliseconds(), 3);
      case "A":
        return h < 12 ? "AM" : "PM";
      case "a":
        return h < 12 ? "am" : "pm";
      case "ZZ":
        return offset(date, false);
      case "Z":
        return offset(date, true);
      default:
        return token;
    }
  });
}

// ── Calendar maths ───────────────────────────────────────────────────────────

const daysInMonth = (year: number, month: number) =>
  new Date(year, month + 1, 0).getDate();

/** Calendar months between two dates, counting only full months. */
function monthsBetween(from: Date, to: Date) {
  const sign = to.getTime() >= from.getTime() ? 1 : -1;
  const [a, b] = sign === 1 ? [from, to] : [to, from];
  let months =
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  // Not a full month yet when b's day/time is before a's.
  const anchor = new Date(a.getTime());
  anchor.setFullYear(
    b.getFullYear(),
    b.getMonth(),
    Math.min(a.getDate(), daysInMonth(b.getFullYear(), b.getMonth())),
  );
  if (anchor.getTime() > b.getTime()) months--;
  return sign * months;
}

const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * MS.day],
  ["month", 30 * MS.day],
  ["week", MS.week],
  ["day", MS.day],
  ["hour", MS.hour],
  ["minute", MS.minute],
  ["second", MS.second],
];

// ── Chain ────────────────────────────────────────────────────────────────────

/** A date in a chain. Each step returns a new `FluentDate`; end with `asDate()`, `asIso()` or `format()`. */
export class FluentDate {
  private readonly date: Date;

  constructor(
    input?: DateInput,
    private readonly zone?: string,
  ) {
    this.date = toDate(input, zone);
  }

  /** A new date at `time`, in this chain's time zone. */
  private at(time: number) {
    return new FluentDate(time, this.zone);
  }
  /** A copy to change with setters (zone-aware when inTimezone() was used). */
  private copy(): Date {
    return toDate(this.date.getTime(), this.zone);
  }
  private changed(change: (d: Date) => void) {
    const d = this.copy();
    change(d);
    return this.at(d.getTime());
  }

  // Adding and subtracting

  add(amount: number, unit: DateUnit) {
    if (unit === "month") return this.addMonths(amount);
    if (unit === "year") return this.addMonths(amount * 12);
    if (unit === "day")
      return this.changed((d) => d.setDate(d.getDate() + amount));
    if (unit === "week")
      return this.changed((d) => d.setDate(d.getDate() + amount * 7));
    return this.at(this.date.getTime() + amount * MS[unit]);
  }
  subtract(amount: number, unit: DateUnit) {
    return this.add(-amount, unit);
  }

  addMilliseconds(n: number) {
    return this.add(n, "millisecond");
  }
  addSeconds(n: number) {
    return this.add(n, "second");
  }
  addMinutes(n: number) {
    return this.add(n, "minute");
  }
  addHours(n: number) {
    return this.add(n, "hour");
  }
  /** Calendar days: the clock time stays the same across a DST change. */
  addDays(n: number) {
    return this.add(n, "day");
  }
  addWeeks(n: number) {
    return this.add(n, "week");
  }
  /** Jan 31 + 1 month is Feb 28 (or 29), not Mar 3. */
  addMonths(n: number) {
    return this.changed((d) => {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
    });
  }
  addYears(n: number) {
    return this.addMonths(n * 12);
  }
  subMinutes(n: number) {
    return this.add(-n, "minute");
  }
  subHours(n: number) {
    return this.add(-n, "hour");
  }
  subDays(n: number) {
    return this.add(-n, "day");
  }
  subWeeks(n: number) {
    return this.add(-n, "week");
  }
  subMonths(n: number) {
    return this.addMonths(-n);
  }
  subYears(n: number) {
    return this.addMonths(-n * 12);
  }

  // Setting parts

  set(parts: {
    year?: number;
    month?: number;
    day?: number;
    hour?: number;
    minute?: number;
    second?: number;
    millisecond?: number;
  }) {
    return this.changed((d) => {
      if (parts.year !== undefined) d.setFullYear(parts.year);
      if (parts.month !== undefined) d.setMonth(parts.month - 1);
      if (parts.day !== undefined) d.setDate(parts.day);
      if (parts.hour !== undefined) d.setHours(parts.hour);
      if (parts.minute !== undefined) d.setMinutes(parts.minute);
      if (parts.second !== undefined) d.setSeconds(parts.second);
      if (parts.millisecond !== undefined) d.setMilliseconds(parts.millisecond);
    });
  }

  // Start and end

  startOf(unit: Exclude<DateUnit, "millisecond">, options: WeekOptions = {}) {
    return this.changed((d) => {
      switch (unit) {
        case "year":
          d.setMonth(0, 1);
          d.setHours(0, 0, 0, 0);
          break;
        case "month":
          d.setDate(1);
          d.setHours(0, 0, 0, 0);
          break;
        case "week": {
          const start = options.weekStartsOn ?? 0;
          d.setDate(d.getDate() - ((d.getDay() - start + 7) % 7));
          d.setHours(0, 0, 0, 0);
          break;
        }
        case "day":
          d.setHours(0, 0, 0, 0);
          break;
        case "hour":
          d.setMinutes(0, 0, 0);
          break;
        case "minute":
          d.setSeconds(0, 0);
          break;
        case "second":
          d.setMilliseconds(0);
          break;
      }
    });
  }
  endOf(unit: Exclude<DateUnit, "millisecond">, options: WeekOptions = {}) {
    const next =
      unit === "week"
        ? this.startOf("week", options).addWeeks(1)
        : this.startOf(unit).add(1, unit);
    return next.addMilliseconds(-1);
  }
  startOfDay() {
    return this.startOf("day");
  }
  endOfDay() {
    return this.endOf("day");
  }
  startOfWeek(options?: WeekOptions) {
    return this.startOf("week", options);
  }
  endOfWeek(options?: WeekOptions) {
    return this.endOf("week", options);
  }
  startOfMonth() {
    return this.startOf("month");
  }
  endOfMonth() {
    return this.endOf("month");
  }
  startOfYear() {
    return this.startOf("year");
  }
  endOfYear() {
    return this.endOf("year");
  }

  // Comparing

  isBefore(other: DateInput) {
    return this.date.getTime() < toDate(other).getTime();
  }
  isAfter(other: DateInput) {
    return this.date.getTime() > toDate(other).getTime();
  }
  /** Same `unit` (default: same instant): `isSame(other, "day")`. */
  isSame(other: DateInput, unit?: Exclude<DateUnit, "millisecond">) {
    if (!unit) return this.date.getTime() === toDate(other).getTime();
    const o = new FluentDate(other, this.zone);
    return this.startOf(unit).valueOf() === o.startOf(unit).valueOf();
  }
  isBetween(start: DateInput, end: DateInput) {
    const t = this.date.getTime();
    return t >= toDate(start).getTime() && t <= toDate(end).getTime();
  }
  isToday() {
    return this.isSame(new FluentDate(undefined, this.zone), "day");
  }
  isPast() {
    return this.date.getTime() < Date.now();
  }
  isFuture() {
    return this.date.getTime() > Date.now();
  }
  isWeekend() {
    const day = this.date.getDay();
    return day === 0 || day === 6;
  }
  isLeapYear() {
    const y = this.date.getFullYear();
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }
  isValid() {
    return !Number.isNaN(this.date.getTime());
  }

  /** `this - other` in whole `unit`s (truncated toward zero). */
  diff(other: DateInput, unit: DateUnit = "millisecond") {
    const o = toDate(other, this.zone);
    if (unit === "month") return monthsBetween(o, this.date);
    if (unit === "year") return Math.trunc(monthsBetween(o, this.date) / 12);
    if (unit === "day" || unit === "week") {
      // Calendar days, so a DST change doesn't lose one.
      let days = Math.round((calendarDay(this.date) - calendarDay(o)) / MS.day);
      // Not a whole day yet when the clock time hasn't come round.
      if (days > 0 && timeOfDay(this.date) < timeOfDay(o)) days--;
      if (days < 0 && timeOfDay(this.date) > timeOfDay(o)) days++;
      return unit === "day" ? days : Math.trunc(days / 7);
    }
    return Math.trunc((this.date.getTime() - o.getTime()) / MS[unit]);
  }

  /** `"3 days ago"`, `"in 2 hours"`, relative to now (or `to`). */
  fromNow(options: DateFormatOptions & { to?: DateInput } = {}) {
    const delta = this.date.getTime() - toDate(options.to).getTime();
    const rtf = new Intl.RelativeTimeFormat(options.locale ?? "en", {
      numeric: "auto",
    });
    for (const [unit, size] of RELATIVE_STEPS) {
      if (Math.abs(delta) >= size || unit === "second") {
        return rtf.format(Math.round(delta / size), unit);
      }
    }
    return rtf.format(0, "second");
  }

  // Time zones

  /** The same instant, read in UTC: `utc().format("HH:mm")` prints UTC time. Needs `@date-fns/tz`. */
  utc() {
    return this.inTimezone("UTC");
  }
  /**
   * The same instant in an IANA time zone. Later steps work in that zone:
   * `inTimezone("America/New_York").startOfDay()` is midnight in New York,
   * and `addDays()` keeps the clock time across its DST changes.
   * Needs `date-fns` and `@date-fns/tz`.
   */
  inTimezone(timeZone: string) {
    return new FluentDate(this.date.getTime(), timeZone);
  }
  /** The time zone set with `inTimezone()`, or `undefined` for the process's local zone. */
  get timeZone() {
    return this.zone;
  }

  // date-fns

  /** Skip Saturdays and Sundays. Needs `date-fns`. */
  addBusinessDays(n: number) {
    return this.at(loadDateFns().addBusinessDays(this.copy(), n).getTime());
  }
  subBusinessDays(n: number) {
    return this.addBusinessDays(-n);
  }
  /** Business days from this date to `other`. Needs `date-fns`. */
  businessDaysUntil(other: DateInput): number {
    return loadDateFns().differenceInBusinessDays(
      toDate(other, this.zone),
      this.copy(),
    );
  }
  /**
   * Run any date-fns function (or any `(date, ...args)` function) on this
   * date. A `Date` result goes on in the chain; anything else is returned.
   *
   *   import { nextFriday, format } from "date-fns";
   *   import { bn } from "date-fns/locale";
   *   DateHelper(d).fns(nextFriday).fns(format, "PPPP", { locale: bn })
   */
  fns<A extends unknown[], R>(
    fn: (date: Date, ...args: A) => R,
    ...args: A
  ): R extends Date ? FluentDate : R {
    const result = fn(this.copy(), ...args);
    return (
      result instanceof Date ? this.at(result.getTime()) : result
    ) as R extends Date ? FluentDate : R;
  }

  /** Run `fn` on the chain and go on with what it returns. */
  pipe(fn: (chain: FluentDate) => FluentDate) {
    return fn(this);
  }
  /** Apply `fn` only when `condition` is true. */
  when(condition: boolean, fn: (chain: FluentDate) => FluentDate) {
    return condition ? fn(this) : this;
  }

  // Output

  /** Format with tokens (`"YYYY-MM-DD HH:mm"`); end with `asString()`. */
  format(pattern: string, options?: DateFormatOptions) {
    return new FormattedDate(format(this.date, pattern, options), this);
  }
  get year() {
    return this.date.getFullYear();
  }
  /** 1–12. */
  get month() {
    return this.date.getMonth() + 1;
  }
  get day() {
    return this.date.getDate();
  }
  /** 0 = Sunday … 6 = Saturday. */
  get weekday() {
    return this.date.getDay();
  }
  get hour() {
    return this.date.getHours();
  }
  get minute() {
    return this.date.getMinutes();
  }
  get second() {
    return this.date.getSeconds();
  }
  get daysInMonth() {
    return daysInMonth(this.date.getFullYear(), this.date.getMonth());
  }

  /** A plain `Date` (a new one each call). */
  asDate() {
    return new Date(this.date.getTime());
  }
  /** ISO 8601 in UTC: `2026-03-15T03:30:00.000Z`. */
  asIso() {
    return new Date(this.date.getTime()).toISOString();
  }
  asTimestamp() {
    return this.date.getTime();
  }
  /** Seconds since the epoch. */
  asUnix() {
    return Math.floor(this.date.getTime() / 1000);
  }
  /** ISO 8601: in the chain's time zone with its offset after `inTimezone()`, else UTC. */
  asString() {
    return this.zone
      ? format(this.date, "YYYY-MM-DD[T]HH:mm:ss.SSSZ")
      : this.asIso();
  }
  toString() {
    return this.asString();
  }
  valueOf() {
    return this.date.getTime();
  }
  toJSON() {
    return this.asIso();
  }
}

/** The date's calendar day (in its own zone) as a UTC timestamp. */
function calendarDay(d: Date) {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function timeOfDay(d: Date) {
  return (
    ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000 +
    d.getMilliseconds()
  );
}

/** The text `format()` produced. End with `asString()`, or `asDate()` to go back to the date. */
export class FormattedDate {
  constructor(
    private readonly text: string,
    private readonly source: FluentDate,
  ) {}
  asString() {
    return this.text;
  }
  asDate() {
    return this.source.asDate();
  }
  toString() {
    return this.text;
  }
  toJSON() {
    return this.text;
  }
}

const facade = {
  /** Now, as a chain. */
  now: () => new FluentDate(),
  /** Today at 00:00, as a chain. */
  today: () => new FluentDate().startOfDay(),
  /**
   * A date from text. With `pattern` (`"DD/MM/YYYY"`) the text must match it
   * and is read as local time; without one, anything `new Date()` reads.
   */
  parse: (text: string, pattern?: string) =>
    new FluentDate(pattern ? parseWith(text, pattern) : text),
  format: (date: DateInput, pattern: string, options?: DateFormatOptions) =>
    new FluentDate(date).format(pattern, options).asString(),
  fromNow: (date: DateInput, options?: DateFormatOptions) =>
    new FluentDate(date).fromNow(options),
  diff: (a: DateInput, b: DateInput, unit?: DateUnit) =>
    new FluentDate(a).diff(b, unit),
  isValid: (date: DateInput) => new FluentDate(date).isValid(),
  /** The earlier of the dates. */
  min: (...dates: DateInput[]) =>
    new FluentDate(Math.min(...dates.map((d) => toDate(d).getTime()))),
  /** The later of the dates. */
  max: (...dates: DateInput[]) =>
    new FluentDate(Math.max(...dates.map((d) => toDate(d).getTime()))),
};

export type DateHelperType = ((value?: DateInput) => FluentDate) &
  typeof facade;

/**
 * Date utilities. Call it with a date (or nothing for now) for a chain, or
 * use its methods directly:
 *
 *   DateHelper(order.createdAt).addDays(30).format("DD MMM YYYY").asString()
 *   DateHelper.fromNow(comment.createdAt)                         // "3 hours ago"
 */
export const DateHelper: DateHelperType = Object.assign(
  (value?: DateInput) => new FluentDate(value),
  facade,
);
