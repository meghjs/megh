import fs from "fs";
import path from "path";
import { stripComments } from "../generators/migration-schema";

/**
 * Where controllers are mounted. A controller only knows its own path; its
 * feature adds a prefix and a version, and src/app.ts the global prefix and
 * versioning. app.ts is read, not run, so only literal values are seen there.
 */

/** What a route's feature adds to it. */
export type Mount = { prefix: string; version?: string | string[] };

export type AppRouting = {
  prefix: string;
  /** Paths the global prefix skips, normalized. */
  exclude: string[];
  versioning?: { type: "uri" | "header"; prefix: string; defaultVersion?: string[] };
  /** Settings app.ts makes with values that can't be read from the source. */
  unread: string[];
};

const LITERAL = /(["'`])((?:(?!\1)[^$\\])*)\1/;
const literals = (text: string) => [...text.matchAll(new RegExp(LITERAL, "g"))].map((m) => m[2]);

export function joinRoute(...parts: string[]): string {
  const joined = "/" + parts.join("/");
  const normalized = joined.replace(/\/{2,}/g, "/");
  return normalized.length > 1 ? normalized.replace(/\/$/, "") : normalized;
}

/** The argument list of the first `.name(` call in `source`, brackets balanced. */
function callArguments(source: string, name: string): string | undefined {
  const start = source.search(new RegExp(`\\.${name}\\s*\\(`));
  if (start === -1) return undefined;
  const open = source.indexOf("(", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "(") depth++;
    else if (source[i] === ")" && --depth === 0) return source.slice(open + 1, i);
  }
  return undefined;
}

/** `key: "1"` or `key: ["1", "2"]` in an options literal. */
function versionsOf(args: string, key: string): string[] | undefined {
  const m = args.match(new RegExp(`\\b${key}\\s*:\\s*(\\[[^\\]]*\\]|["'\`][^"'\`]*["'\`])`));
  const found = m ? literals(m[1]) : [];
  return found.length ? found : undefined;
}

export function readAppRouting(appSource: string): AppRouting {
  const source = stripComments(appSource);
  const routing: AppRouting = { prefix: "", exclude: [], unread: [] };

  const prefix = callArguments(source, "setGlobalPrefix");
  if (prefix !== undefined) {
    const literal = prefix.match(new RegExp(`^\\s*${LITERAL.source}\\s*(?:,|$)`));
    if (literal) {
      routing.prefix = literal[2];
      const exclude = prefix.match(/\bexclude\s*:\s*\[([^\]]*)\]/);
      if (exclude) routing.exclude = literals(exclude[1]).map((p) => joinRoute(p));
    } else {
      routing.unread.push("setGlobalPrefix()");
    }
  }

  const versioning = callArguments(source, "useVersioning");
  if (versioning !== undefined) {
    const type = versioning.match(/\btype\s*:\s*["'`](uri|header)["'`]/)?.[1] as "uri" | "header" | undefined;
    if (type) {
      const given = versioning.match(new RegExp(`\\bprefix\\s*:\\s*${LITERAL.source}`));
      routing.versioning = {
        type,
        prefix: given ? given[2] : "v",
        defaultVersion: versionsOf(versioning, "defaultVersion"),
      };
    } else {
      routing.unread.push("useVersioning()");
    }
  }
  return routing;
}

/** Routing from src/app.ts; without one, controllers are served at their own paths. */
export function appRouting(srcDir: string): AppRouting {
  const file = path.join(srcDir, "app.ts");
  return readAppRouting(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
}

/** The URL(s) a controller route answers, as core's router builds them. */
export function mountRoute(
  route: { path: string; versions?: string[] },
  mount: Mount | undefined,
  app: AppRouting,
): { path: string; version?: string }[] {
  const own = joinRoute(mount?.prefix ?? "", route.path);
  const prefix = app.exclude.includes(own) ? "" : app.prefix;
  const v = app.versioning;
  const versions = route.versions ?? (mount?.version !== undefined ? [mount.version].flat() : v?.defaultVersion);
  if (!v || !versions) return [{ path: joinRoute(prefix, own) }];
  return versions.map((version) => ({
    path: v.type === "uri" ? joinRoute(prefix, `${v.prefix}${version}`, own) : joinRoute(prefix, own),
    version,
  }));
}

// ── Static: features read from their source ───────────────────────────────

type ScannedFeature = Mount & {
  controllers: { name: string; file?: string }[];
  /** Folders of `useControllers({ auto: true })`, relative to the project. */
  scans: string[];
};

/** The features declared in one *.feature.ts, without running it. */
export function scanFeatures(source: string, file: string): ScannedFeature[] {
  const code = stripComments(source);
  const imports = new Map<string, string>();
  for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']*)["']/g)) {
    const from = path.resolve(path.dirname(file), m[2].replace(/\.js$/, "")) + ".ts";
    for (const spec of m[1].split(",")) {
      const local = spec.trim().split(/\s+as\s+/).pop();
      if (local) imports.set(local, from);
    }
  }
  const created = [...code.matchAll(/\bcreateFeature\s*\(\s*(["'`])([^"'`]*)\1\s*\)/g)];
  return created.map((m, i) => {
    const body = code.slice(m.index!, created[i + 1]?.index);
    const feature: ScannedFeature = { prefix: "", controllers: [], scans: [] };
    feature.prefix = callArguments(body, "usePrefix")?.match(LITERAL)?.[2] ?? "";
    const version = literals(callArguments(body, "useVersion") ?? "");
    if (version.length) feature.version = version;
    for (const call of body.matchAll(/\.useControllers\s*\(\s*(\[[^\]]*\]|\{[^}]*\})/g)) {
      if (call[1].startsWith("[")) {
        for (const name of call[1].slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean)) {
          feature.controllers.push({ name, file: imports.get(name) });
        }
      } else {
        const folder = call[1].match(new RegExp(`\\bpath\\s*:\\s*${LITERAL.source}`));
        feature.scans.push(folder ? folder[2] : `src/features/${m[2]}`);
      }
    }
    return feature;
  });
}

/** The feature that owns a controller found in `file`. */
export function featureOf(
  features: ScannedFeature[],
  controller: string,
  file: string,
  root: string,
): Mount | undefined {
  return features.find(
    (f) =>
      f.controllers.some((x) => x.name === controller && (!x.file || !fs.existsSync(x.file) || x.file === file)) ||
      f.scans.some((dir) => file.startsWith(path.resolve(root, dir) + path.sep)),
  );
}
