/**
 * Everything the ORM uses from Megh's core, in one place.
 *
 * The ORM is written as a plugin so it can move to its own package,
 * `@meghjs/orm`. Files in `orm/` import core only through this module (a lint
 * rule enforces it). The exports are grouped by the entry point each symbol
 * is reachable from, so the move is: point the first group at
 * "@meghjs/core" (`Container` is public there as `MeghContainer`), the
 * second at "@meghjs/core/internal", and change the module augmentation
 * below to augment "@meghjs/core". Imports stay relative while the ORM
 * lives in core, because importing core's own index from here would be a
 * load cycle.
 */
import type { DatabaseOptions } from "./config";
import type { MeghConfigClass } from "../config/config";
import type { Kysely } from "kysely";

// ─── From "@meghjs/core" ────────────────────────────────────────────────────
export { Container, Token } from "../di"; // Container = MeghContainer
export type { ContainerApi } from "../di";
export { BadRequestException, NotFoundException } from "../common/exceptions";
export {
  normalizePageRequest,
  paginated,
  type PageRequest,
  type Paginated,
} from "../collection/pagination";
export { loadPackageFromClient } from "../common/utils/common-utils";
export { MeghConfig, type MeghConfigClass } from "../config/config";
export { Environment } from "../config/environment-variables";
export { definePlugin, type PluginContext } from "../plugins/plugin";
export { instrumentKysely } from "../observability/traces";
export { registerSchemaProvider } from "../openapi/responses";
export type { SchemaClass, SchemaObject } from "../openapi/openapi";
export {
  setMessagingStore,
  OUTBOX_TABLE,
  LOCKS_TABLE,
  DEDUPE_TABLE,
} from "../messaging/store";
export type {
  MessagingStore,
  MessagingTable,
  OutboxRecord,
} from "../messaging/store";

// ─── From "@meghjs/core/internal" (outside semver) ──────────────────────────
export { SystemUseError, loadUserModule } from "../internal";

declare module "../core/application" {
  interface MeghApplication {
    /**
     * Connect Megh's ORM. Pass the connection settings, an `@AppConfig`
     * class that builds them, or nothing to read them from the environment
     * (`DATABASE_URL`, or `DB_DIALECT`, `DB_HOST`, `DB_PORT`, `DB_USER`,
     * `DB_PASSWORD`, `DB_NAME`).
     *
     * The connection is checked when the app starts and closed when it
     * shuts down.
     *
     * ```ts
     * app.useMeghORM({ dialect: "postgres", url: process.env.DATABASE_URL });
     * ```
     */
    useMeghORM(
      options?: DatabaseOptions | MeghConfigClass<DatabaseOptions>,
    ): this;
    /**
     * @deprecated Use `useMeghORM()`, which creates the connection for you.
     * Kept for apps that build their own Kysely instance.
     */
    useDatabase(db: Kysely<any>): this;
  }
}
