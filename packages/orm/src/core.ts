/**
 * Everything the ORM uses from Megh's core, in one place. Other files in
 * `src/` import core only through this module (a lint rule enforces it).
 *
 * `@meghjs/core` is a peer dependency, never a dependency: the app and the
 * ORM must share one copy of core (one DI container, one set of decorator
 * metadata). `@meghjs/core/internal` holds what the root doesn't export; it
 * is outside semver, which is why the peer range is pinned to the minor.
 */
import type { DatabaseOptions } from "./config";
import type { MeghConfigClass } from "@meghjs/core";
import type { Kysely } from "kysely";

export {
  MeghContainer as Container,
  Token,
  BadRequestException,
  NotFoundException,
  normalizePageRequest,
  paginated,
  loadPackageFromClient,
  MeghApplication,
  MeghConfig,
  Environment,
  definePlugin,
  instrumentKysely,
  registerSchemaProvider,
  setMessagingStore,
  OUTBOX_TABLE,
  LOCKS_TABLE,
  DEDUPE_TABLE,
} from "@meghjs/core";
export type {
  ContainerApi,
  PageRequest,
  Paginated,
  MeghConfigClass,
  PluginContext,
  SchemaClass,
  SchemaObject,
  MessagingStore,
  MessagingTable,
  OutboxRecord,
} from "@meghjs/core";
export { SystemUseError, loadUserModule } from "@meghjs/core/internal";

declare module "@meghjs/core" {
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
     * app.useOrm({ dialect: "postgres", url: process.env.DATABASE_URL });
     * ```
     */
    useOrm(options?: DatabaseOptions | MeghConfigClass<DatabaseOptions>): this;
    /** @deprecated Use `useOrm()`. Removed in 1.0. */
    useMeghORM(
      options?: DatabaseOptions | MeghConfigClass<DatabaseOptions>,
    ): this;
    /**
     * @deprecated Use `useOrm()`, which creates the connection for you.
     * Kept for apps that build their own Kysely instance.
     */
    useDatabase(db: Kysely<any>): this;
  }
}
