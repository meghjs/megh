---
title: Upcoming changes
description: "Changes on main since 0.8.0 that will ship in the next release: internal exports removed from @meghjs/core, renamed exports (ValidateOptions, ArrayNotEmpty, Injectable, generateSwaggerSchema, EventDispatchOptions, SocketDispatchOptions), and new HttpExceptions shortcuts."
---

# Upcoming changes

These changes are on `main` and ship in the next release. This page becomes
the upgrade guide for that release.

Upgrading from 0.7? See [Upgrading to 0.8](/getting-started/upgrading-0.8)
first.

::: tip Upgrade with one command
Commit your work, then run:

```sh
npx @meghjs/cli@next upgrade --tag next
```

[`megh upgrade`](/cli/basic#upgrade) renames the exports listed under
[Renamed exports](#renamed-exports) and leaves a `TODO(megh-upgrade)` comment
on every import of a [removed export](#internal-exports-are-removed). Add
`--dry-run` to see the changes first.
:::

Each item below says how to tell whether it affects you.

## Renamed exports

Some `@meghjs/core` exports had a typo, duplicated another export, or were
named inconsistently. The old names are removed.

| Before | After |
| --- | --- |
| `ValidateOptons` | `ValidateOptions` |
| `IsArrayNotEmpty` | `ArrayNotEmpty` (see [below](#isarraynotempty-is-now-arraynotempty)) |
| `Utility` | `Injectable` |
| `Helper` | `Injectable` |
| `GetSchema` | `generateSwaggerSchema` |
| `DispatchOption` (events, `EventDispatcher.dispatch`) | `EventDispatchOptions` |
| `DispatchOptions` (Socket.IO, `SocketEventDispatcher`, `@DispatchNow`) | `SocketDispatchOptions` |

**Affects you if** your code imports any name in the left column. Rename the
import and its uses:

```ts
// Before
import { Utility, GetSchema, type DispatchOption } from '@meghjs/core';

@Utility()
export class Slugger {}

// After
import { Injectable, generateSwaggerSchema, type EventDispatchOptions } from '@meghjs/core';

@Injectable()
export class Slugger {}
```

`OpenApiResponse` and `OpenApiProperty` are unchanged; they were exported
twice, and now once.

### `IsArrayNotEmpty` is now `ArrayNotEmpty`

`@IsArrayNotEmpty()` was the same check as `@ArrayNotEmpty()` with its own
constraint key and message. With `@ArrayNotEmpty()`, a failed check reports
the key `arrayNotEmpty` and the message `items should not be empty`, instead
of `isArrayWithAtLeastOneElement` and `items must contain at least one item.`

**Affects you if** a client or test reads that key or message. Pass
`{ message }` to keep your own text.

## Internal exports are removed

`@meghjs/core` exported about 60 names that Megh uses internally. They are no
longer exported, so 1.0 doesn't promise them:

- **Metadata keys**: `ROUTE_META_KEY`, `CONTROLLER_META_KEY`,
  `PARAM_META_KEY`, `QUERY_META_KEY`, `REQUEST_BODY_META_KEY`,
  `REQUEST_BODY_FILE_KEY`, `REQUEST_BODY_FILES_KEY`, `REQUEST_USER_META_KEY`,
  `REQUEST_HEADER_META_KEY`, `REQUEST_SESSION_META_KEY`,
  `DATASOURCE_META_KEY`, `AUTHORIZATION_META_KEY`, `PUBLIC_META_KEY`,
  `API_CONTROLLER_METADATA_KEY`, `REQUEST_METADATA_KEY`,
  `HTTP_CODE_META_KEY`, `REDIRECT_META_KEY`, `RESPONSE_HEADERS_META_KEY`,
  `CATCH_META_KEY`, `FILTERS_META_KEY`.
- **Registries**: `registerController`, `getRegisteredControllers`,
  `isController`, `registerService`, `getRegisteredServices`,
  `createControllerDecorator`, `getDeclaredFilters`,
  `registerSocketSubscriber`, `getSocketSubscribers`, `isPrivate`,
  `getPrivateChannelResolver`, `EventSubscriberRegistry`.
- **Compiled-validation helpers**: `checkHelpers`, `stringLength`, `isLength`.
- **Router types**: `ParamMetaOptions`, `ParamMetaFilesOptions`,
  `MethodParamMeta`, `IRoute`, `FuncRoute`.
- **Helpers**: `isConstructor`, `formatUrl`, `parsedPath`, `normalizePath`,
  `sleep`, `pick`, `exclude`, `autoCast`, `normalizeQueryDeep`,
  `transformObjectByInstanceToObject`, `jsonToJs`, `jsonToInstance`,
  `getDataType`, `isValidType`, `isValidJsonString`, `isClassValidatorClass`,
  `validateObjectByInstance`, `REQUEST_VALIDATION_OPTIONS`,
  `formatValidationMessage`.

**Affects you if** your code imports one of them. Use the public API instead:
`transformAndValidate` or `validateDto` to validate a value against a DTO,
`@Controller` for controllers, `@UseFilters` for filters. For a small helper
such as `sleep` or `pick`, write your own.

## Added

- `HttpExceptions.notAcceptable()` (406), `HttpExceptions.requestTimeout()`
  (408), `HttpExceptions.badGateway()` (502) and
  `HttpExceptions.gatewayTimeout()` (504), next to the exception classes they
  build.
- `DEFAULT_ALLOWED_UPLOAD_EXTENSIONS`, the extensions uploads accept by
  default, so you can extend the list:

  ```ts
  storage.configure({
    allowedExtensions: [...DEFAULT_ALLOWED_UPLOAD_EXTENSIONS, '.heic'],
  });
  ```
