---
title: Helpers
description: StringHelper, NumberHelper, DateHelper and PathHelper — everyday utilities as one-call facades or immutable chains, with optional date-fns support.
---

# Helpers

`@meghjs/core` has four helpers for everyday work with strings, numbers, dates
and paths. Each one works in two ways:

```ts
import { StringHelper, DateHelper } from '@meghjs/core';

// Facade: one call, a plain value back
StringHelper.snakeCase('UserProfile');            // 'user_profile'

// Chain: call it with a value, chain steps, end with as*()
StringHelper('  Hello World ').trim().slug().asString();          // 'hello-world'
DateHelper().addDays(3).startOfDay().format('YYYY-MM-DD').asString();
```

- **Chains are immutable.** Each step returns a new value; the one you started
  from never changes.
- **End a chain with `as*()`:** `asString()`, `asNumber()`, `asDate()`,
  `asIso()`. Chains also work in template strings (`${...}`) and
  `JSON.stringify`, so you can often skip it.
- **No extra packages,** except for the advanced date methods, which use
  [date-fns](#advanced-dates-with-date-fns) when it's installed.

## StringHelper

```ts
StringHelper.camelCase('user_profile');      // 'userProfile'
StringHelper.pascalCase('user-profile');     // 'UserProfile'
StringHelper.kebabCase('UserProfile');       // 'user-profile'
StringHelper.headline('user_profile_id');    // 'User Profile Id'
StringHelper.slug('Héllo, Wörld!');          // 'hello-world'
StringHelper.limit('Hello world', 5);        // 'Hello…'
StringHelper.mask('4111222233334444', '*', 0, 12); // '************4444'
StringHelper.plural('category');             // 'categories'
StringHelper.random(32);                     // cryptographically random
```

| Group | Methods |
| --- | --- |
| Case | `camelCase` `pascalCase` `snakeCase` `kebabCase` `titleCase` `headline` `upperCase` `lowerCase` `upperFirst` `lowerFirst` `slug` |
| Shape | `limit` `words` `mask` `squish` `trim(chars?)` `padStart` `padEnd` |
| Pieces | `before` `after` `between` `replace` `prepend` `append` `stripTags` `escapeHtml` |
| Checks | `contains` `startsWith` `endsWith` `isEmpty` `isEmail` `isUrl` `isUuid` |
| Words | `plural(word, count?)` `singular` `splitWords` |
| Makers | `random(length)` `uuid()` |

Chains also have `when(condition, fn)` and `pipe(fn)`:

```ts
StringHelper(title)
  .squish()
  .when(isDraft, (s) => s.prepend('[Draft] '))
  .limit(60)
  .asString();
```

## NumberHelper

```ts
NumberHelper.round(1.005, 2);                 // 1.01
NumberHelper.currency(19.99, 'USD');          // '$19.99'
NumberHelper.percent(0.256);                  // '25.6%'
NumberHelper.fileSize(1536);                  // '1.5 KB'
NumberHelper.abbreviate(1_200_000);           // '1.2M'
NumberHelper.ordinal(22);                     // '22nd'
NumberHelper.parse('1.234,5', 'de-DE');       // 1234.5

NumberHelper(price).multiply(1.15).round(2).currency('EUR', { locale: 'de-DE' }).asString();
```

| Group | Methods |
| --- | --- |
| Chain | `round` `floor` `ceil` `abs` `clamp` `add` `subtract` `multiply` `divide` `pipe` |
| Formats | `format({ locale, decimals })` `currency` `percent` `fileSize` `abbreviate` `ordinal` |
| Checks | `isBetween` `isInteger` `isPositive` `isNegative` |
| Facade only | `parse(text, locale?)` `random(min, max)` |

## DateHelper

`DateHelper()` is now. `DateHelper(value)` takes a `Date`, a timestamp or ISO
text.

```ts
DateHelper(order.createdAt).addDays(30).format('DD MMM YYYY').asString(); // '14 Apr 2026'
DateHelper.fromNow(comment.createdAt);                                     // '3 hours ago'
DateHelper.parse('15/03/2026', 'DD/MM/YYYY').asDate();
DateHelper(a).diff(b, 'day');
DateHelper(a).isSame(b, 'month');
```

| Group | Methods |
| --- | --- |
| Maths | `add(n, unit)` `subtract(n, unit)` `addDays` `addHours` `addMonths` … `subDays` … `set({ month, day, … })` |
| Start and end | `startOf(unit)` `endOf(unit)` `startOfDay` `endOfMonth` `startOfWeek({ weekStartsOn })` … |
| Compare | `isBefore` `isAfter` `isSame(other, unit?)` `isBetween` `isToday` `isPast` `isFuture` `isWeekend` `isLeapYear` `isValid` |
| Measure | `diff(other, unit)` `fromNow({ locale })` |
| Parts | `year` `month` (1–12) `day` `weekday` `hour` `minute` `second` `daysInMonth` |
| Output | `format(pattern)` `asDate()` `asIso()` `asTimestamp()` `asUnix()` |
| Facade only | `now()` `today()` `parse(text, pattern?)` `min(...)` `max(...)` |

`addMonths` keeps the day inside the month: Jan 31 + 1 month is Feb 28 (or 29).
`addDays` keeps the clock time across a DST change; `addHours(24)` doesn't.

### Format tokens

| Token | Output | Token | Output |
| --- | --- | --- | --- |
| `YYYY` `YY` | 2026, 26 | `HH` `H` | 09, 9 (24-hour) |
| `MMMM` `MMM` | March, Mar | `hh` `h` | 09, 9 (12-hour) |
| `MM` `M` | 03, 3 | `mm` `m` | 05, 5 |
| `DD` `D` | 07, 7 | `ss` `s` `SSS` | seconds, milliseconds |
| `dddd` `ddd` | Saturday, Sat | `A` `a` | PM, pm |
| `Z` `ZZ` | +06:00, +0600 | `[text]` | printed as is |

Month and weekday names follow `locale`: `format('D MMMM', { locale: 'bn' })`.

### Advanced dates with date-fns

Install [date-fns](https://date-fns.org) for business days and to run any
date-fns function in a chain. Add `@date-fns/tz` for time zones:

```sh
npm install date-fns @date-fns/tz
```

```ts
import { DateHelper } from '@meghjs/core';
import { nextFriday, format } from 'date-fns';
import { bn } from 'date-fns/locale';

// Business days (date-fns)
DateHelper(invoice.issuedAt).addBusinessDays(10).asDate();
DateHelper(start).businessDaysUntil(end);

// Any date-fns function: a Date result goes on in the chain
DateHelper(d).fns(nextFriday).fns(format, 'PPPP', { locale: bn });

// Time zones (@date-fns/tz): later steps work in that zone
DateHelper(meeting.startsAt)
  .inTimezone('America/New_York')
  .startOfDay()                      // midnight in New York
  .format('YYYY-MM-DD HH:mm Z')
  .asString();
DateHelper(d).utc().format('HH:mm').asString();
```

Both packages are optional peer dependencies. Without them everything above
the "Advanced" heading works. `addBusinessDays()`, `businessDaysUntil()`,
`inTimezone()` and `utc()` then throw an error that names the package to
install. `fns()` works with any function you pass it.

## PathHelper

```ts
PathHelper.getCurrentDirectory();                  // process.cwd()
PathHelper.directoryOf(import.meta.url);           // this module's folder (ESM __dirname)
const info = await PathHelper.getFileInfo('uploads/report.pdf');
// { path, name: 'report', base: 'report.pdf', extension: '.pdf', directory,
//   size, isFile, isDirectory, isSymbolicLink, createdAt, modifiedAt,
//   mimeType: 'application/pdf' }

PathHelper('src').join('features', 'billing', 'billing.feature.ts').toPosix().asString();
PathHelper(file).withExtension('.json').asString();
```

| Group | Methods |
| --- | --- |
| Facade | `getCurrentDirectory` `directoryOf` `getFileInfo` `getFileInfoSync` `separator` |
| Chain | `join` `resolve` `relativeTo` `normalize` `toPosix` `parent` `withExtension` `withBase` |
| Parts | `basename` `fileName` (without extension) `extension` `directory` `mimeType` |
| Checks | `isAbsolute` `isInside(root)` `exists()` `existsSync()` |

`isInside` guards paths built from user input against `../` escapes:

```ts
if (!PathHelper.isInside(uploadsDir, requestedFile)) {
  throw new ForbiddenException();
}
```
