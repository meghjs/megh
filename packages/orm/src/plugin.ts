/**
 * The ORM as a Megh plugin. The package's `"megh": { "plugin": … }` entry
 * points here, so an app that depends on `@meghjs/orm` gets `useOrm()`
 * without registering anything.
 */
import type { Kysely } from "kysely";
import {
  Environment,
  MeghApplication,
  MeghConfig,
  SystemUseError,
  definePlugin,
  type MeghConfigClass,
  type PluginContext,
} from "./core";
import {
  describeConnection,
  resolveDatabaseOptions,
  type DatabaseOptions,
} from "./config";
import { createDatabase, pingDatabase, verifyConnection } from "./connect";
import { setConnection } from "./connection";
import { setNamingStrategy } from "./naming";

function isConfigClass(value: unknown): value is MeghConfigClass {
  return typeof value === "function" && value.prototype instanceof MeghConfig;
}

function readEnv(ctx: PluginContext) {
  const env = ctx.container.get(Environment);
  return (key: string) => env.get<string | undefined>(key);
}

let warnedUseDatabase = false;
let warnedUseMeghOrm = false;

/**
 * The app and the ORM must share one `@meghjs/core`. With two copies (the
 * ORM's own nested under node_modules/@meghjs/orm), models would register
 * in a container the app never reads, and nothing would say why.
 */
export function assertSameCore(app: unknown): void {
  if (app instanceof MeghApplication) return;
  throw new SystemUseError(
    "[Megh ORM] Two copies of @meghjs/core are installed: the app's and the one @meghjs/orm loads. " +
      "Install matching versions (npm install @meghjs/core@<version> @meghjs/orm@<version>) " +
      "and check `npm ls @meghjs/core` shows a single copy.",
  );
}

export const ormPlugin = definePlugin({
  name: "@meghjs/orm",
  register(ctx) {
    assertSameCore(ctx.app);
    const useOrm = (
      options?: DatabaseOptions | MeghConfigClass<DatabaseOptions>,
    ) => {
        const given = isConfigClass(options)
          ? ctx.container
              .get<MeghConfig<DatabaseOptions>>(options)
              .config(ctx.container.get(Environment))
          : options;
        const resolved = resolveDatabaseOptions(given, readEnv(ctx));
        if (resolved.naming) setNamingStrategy(resolved.naming);
        const db = createDatabase(resolved);
        setConnection(db);
        ctx.onInit(async () => {
          await verifyConnection(db, resolved);
          ctx.logger.info(`Connected to ${describeConnection(resolved)}`);
        });
        ctx.onClose(() => db.destroy());
        ctx.addHealthCheck("database", () => pingDatabase(db));
        return ctx.app;
      };

    ctx.extend("useOrm", useOrm);

    ctx.extend("useMeghORM", (options?: Parameters<typeof useOrm>[0]) => {
      if (!warnedUseMeghOrm) {
        warnedUseMeghOrm = true;
        ctx.logger.warn(
          "app.useMeghORM() is deprecated and will be removed in 1.0. Use app.useOrm().",
        );
      }
      return useOrm(options);
    });

    ctx.extend("useDatabase", (db: Kysely<any>) => {
      if (!warnedUseDatabase) {
        warnedUseDatabase = true;
        ctx.logger.warn(
          "app.useDatabase(kysely) is deprecated. Use app.useOrm({ dialect, url }); Megh creates the connection.",
        );
      }
      setConnection(db);
      ctx.onClose(() => db.destroy());
      ctx.addHealthCheck("database", () => pingDatabase(db));
      return ctx.app;
    });
  },
});

export default ormPlugin;
