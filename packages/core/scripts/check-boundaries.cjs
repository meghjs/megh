#!/usr/bin/env node
/**
 * Module boundaries inside @meghjs/core, ahead of splitting modules into
 * their own packages (see .internal/package-split/).
 *
 * A "split" module (orm, queue, mail, storage) may import core, but core may
 * not import it: once it is its own package, core can't depend on it. Every
 * import that breaks this is an "inbound" crossing. Today's crossings are
 * listed in boundaries.baseline.json; --check fails on any new one, so the
 * count can only go down.
 *
 *   node scripts/check-boundaries.mjs                  summary
 *   node scripts/check-boundaries.mjs --check          fail on new crossings
 *   node scripts/check-boundaries.mjs --json           everything, as JSON
 *   node scripts/check-boundaries.mjs --write-baseline accept today's crossings
 *
 * Imports are read with the TypeScript parser: static imports and exports,
 * `import()` and `require()` (Megh loads optional modules lazily).
 */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const BASELINE = path.join(__dirname, "boundaries.baseline.json");

/** Modules planned to become their own packages. */
// The ORM was the first to go: @meghjs/orm since 0.10.
const SPLIT = ["queue", "mail", "storage"];
/** Messaging transport drivers that should become optional peers. */
const DRIVER_PACKAGES = ["@redis/client", "amqplib", "bullmq", "ioredis"];

const args = new Set(process.argv.slice(2));

// ─── Read every import ─────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts"))
      out.push(full);
  }
  return out;
}

const rel = (file) => path.relative(SRC, file).split(path.sep).join("/");
/** Top-level folder under src, or "(root)" for src/index.ts and friends. */
const moduleOf = (relPath) =>
  relPath.includes("/") ? relPath.split("/")[0] : "(root)";
const isTest = (relPath) => /\.(test|spec|integration\.test)\.ts$/.test(relPath);

function resolveRelative(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [
    base + ".ts",
    path.join(base, "index.ts"),
    base,
  ]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile())
      return candidate;
  }
  return base + ".ts";
}

/** Each import in a file: { spec, line, names, kind, typeOnly }. */
function importsOf(file) {
  const text = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found = [];
  const line = (node) =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const names = [];
      let typeOnly = false;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        typeOnly = !!clause?.isTypeOnly;
        if (clause?.name) names.push("default");
        const nb = clause?.namedBindings;
        if (nb && ts.isNamespaceImport(nb)) names.push("*");
        if (nb && ts.isNamedImports(nb)) {
          const all = nb.elements.map((e) => ({
            name: (e.propertyName ?? e.name).text,
            type: e.isTypeOnly,
          }));
          for (const e of all) names.push(e.name);
          if (all.length > 0 && all.every((e) => e.type)) typeOnly = true;
        }
      } else {
        typeOnly = node.isTypeOnly;
        if (!node.exportClause) names.push("*");
        else if (ts.isNamedExports(node.exportClause))
          for (const e of node.exportClause.elements)
            names.push((e.propertyName ?? e.name).text);
      }
      found.push({
        spec: node.moduleSpecifier.text,
        line: line(node),
        names,
        kind: ts.isImportDeclaration(node) ? "import" : "re-export",
        typeOnly,
      });
    } else if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]) &&
      ((ts.isIdentifier(node.expression) &&
        node.expression.text === "require") ||
        node.expression.kind === ts.SyntaxKind.ImportKeyword)
    ) {
      found.push({
        spec: node.arguments[0].text,
        line: line(node),
        names: ["(lazy)"],
        kind: "lazy",
        typeOnly: false,
      });
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      found.push({
        spec: node.argument.literal.text,
        line: line(node),
        names: [node.qualifier ? node.qualifier.getText(sf) : "*"],
        kind: "import-type",
        typeOnly: true,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** Bare specifier → npm package name (`@scope/pkg/x` → `@scope/pkg`). */
function packageName(spec) {
  if (spec.startsWith("node:")) return null;
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}
const BUILTINS = new Set(require("node:module").builtinModules);

const files = walk(SRC);
const edges = []; // between modules
const packages = new Map(); // module → Map(pkg → { files:Set, lazy:boolean })

for (const file of files) {
  const from = rel(file);
  const fromModule = moduleOf(from);
  for (const imp of importsOf(file)) {
    if (imp.spec.startsWith(".")) {
      const to = rel(resolveRelative(file, imp.spec));
      const toModule = moduleOf(to);
      if (toModule === fromModule) continue;
      edges.push({ from, fromModule, to, toModule, ...imp, test: isTest(from) });
    } else {
      const pkg = packageName(imp.spec);
      if (!pkg || BUILTINS.has(pkg)) continue;
      if (!packages.has(fromModule)) packages.set(fromModule, new Map());
      const byPkg = packages.get(fromModule);
      if (!byPkg.has(pkg)) byPkg.set(pkg, { files: new Set(), lazy: true });
      const entry = byPkg.get(pkg);
      entry.files.add(from);
      if (imp.kind !== "lazy" && !imp.typeOnly) entry.lazy = false;
    }
  }
}

// ─── Public API of @meghjs/core (src/index.ts and src/internal.ts) ────────

/**
 * Every symbol a split package can import from core, mapped to where it gets
 * it: `@meghjs/core` (under its root name, which may differ: `Container` is
 * public as `MeghContainer`) or `@meghjs/core/internal` (outside semver).
 */
function publicExports() {
  const entries = [
    ["index.ts", "@meghjs/core"],
    ["internal.ts", "@meghjs/core/internal"],
  ].filter(([file]) => fs.existsSync(path.join(SRC, file)));
  const program = ts.createProgram(
    entries.map(([file]) => path.join(SRC, file)),
    {
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      esModuleInterop: true,
      skipLibCheck: true,
      noEmit: true,
      types: ["node"],
    },
  );
  const checker = program.getTypeChecker();
  const out = new Map(); // source name → "@meghjs/core" or "… as RootName"
  for (const [file, entry] of entries) {
    const sf = program.getSourceFile(path.join(SRC, file));
    for (const s of checker.getExportsOfModule(checker.getSymbolAtLocation(sf))) {
      const target = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
      const source = target.name;
      const via = source === s.name ? entry : `${entry} as ${s.name}`;
      // The root wins over internal; a direct name wins over an alias.
      if (!out.has(s.name)) out.set(s.name, entry);
      if (!out.has(source)) out.set(source, via);
    }
  }
  return out;
}

// ─── Classify ──────────────────────────────────────────────────────────────

const splitSet = new Set(SPLIT);
// File to file, without line numbers, so edits elsewhere in a file don't shift it.
const key = (e) => `${e.from} -> ${e.to}`;

/** core (or another split module's non-split peer) importing a split module. */
const inbound = edges.filter(
  (e) => splitSet.has(e.toModule) && !splitSet.has(e.fromModule),
);
/** split module → split module: becomes a package → package dependency. */
const between = edges.filter(
  (e) => splitSet.has(e.toModule) && splitSet.has(e.fromModule),
);
/** split module → core: becomes `from "@meghjs/core"`. */
const outbound = edges.filter(
  (e) => splitSet.has(e.fromModule) && !splitSet.has(e.toModule),
);

function summary() {
  const pub = publicExports();
  const out = {};
  for (const mod of SPLIT) {
    const own = files.filter((f) => moduleOf(rel(f)) === mod);
    const src = own.filter((f) => !isTest(rel(f)));
    const lines = src.reduce(
      (n, f) => n + fs.readFileSync(f, "utf8").split("\n").length,
      0,
    );
    const outEdges = outbound.filter((e) => e.fromModule === mod);
    const used = new Map(); // symbol → { modules:Set, public:boolean, test }
    for (const e of outEdges) {
      for (const name of e.names) {
        if (name === "*" || name === "default" || name === "(lazy)") continue;
        const k = `${name}@${e.to}`;
        if (!used.has(k))
          used.set(k, {
            name,
            from: e.to,
            public: pub.has(name),
            via: pub.get(name),
            testOnly: true,
            sites: [],
          });
        const u = used.get(k);
        if (!e.test) u.testOnly = false;
        u.sites.push(`${e.from}:${e.line}`);
      }
    }
    out[mod] = {
      files: src.length,
      tests: own.length - src.length,
      lines,
      inbound: inbound.filter((e) => e.toModule === mod),
      dependsOnSplit: [
        ...new Set(between.filter((e) => e.fromModule === mod).map((e) => e.toModule)),
      ],
      coreModulesUsed: [...new Set(outEdges.map((e) => e.toModule))].sort(),
      internalSymbols: [...used.values()].filter((u) => !u.public),
      publicSymbols: [...used.values()].filter((u) => u.public).length,
      packages: Object.fromEntries(
        [...(packages.get(mod) ?? new Map())].map(([p, v]) => [
          p,
          { lazy: v.lazy, files: [...v.files] },
        ]),
      ),
    };
  }
  const drivers = {};
  for (const [mod, byPkg] of packages) {
    for (const [p, v] of byPkg) {
      if (!DRIVER_PACKAGES.includes(p)) continue;
      (drivers[p] ??= []).push({ module: mod, lazy: v.lazy, files: [...v.files] });
    }
  }
  return { split: SPLIT, modules: out, between, drivers };
}

// ─── Modes ─────────────────────────────────────────────────────────────────

const loadBaseline = () =>
  fs.existsSync(BASELINE)
    ? new Set(JSON.parse(fs.readFileSync(BASELINE, "utf8")).inbound)
    : new Set();

if (args.has("--write-baseline")) {
  const list = [...new Set(inbound.map(key))].sort();
  fs.writeFileSync(
    BASELINE,
    JSON.stringify(
      {
        note: "Known imports from core into modules planned to split out. Remove entries as they are fixed; never add. See .internal/package-split/.",
        inbound: list,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Wrote ${list.length} crossings to ${path.relative(ROOT, BASELINE)}`);
} else if (args.has("--check")) {
  const baseline = loadBaseline();
  const current = new Set(inbound.map(key));
  const added = [...current].filter((k) => !baseline.has(k));
  const fixed = [...baseline].filter((k) => !current.has(k));
  if (fixed.length) {
    console.log(
      `${fixed.length} baseline crossing(s) are gone; run --write-baseline to lock that in:`,
    );
    for (const k of fixed) console.log("  - " + k);
  }
  if (added.length) {
    console.error(
      `\n${added.length} new import(s) from core into a module that is being split out (${SPLIT.join(", ")}):`,
    );
    for (const k of added) console.error("  + " + k);
    console.error(
      "\nCore can't depend on these modules once they are packages. Invert the dependency\n" +
        "(a registry or hook in core that the module fills in), or move the code. See .internal/package-split/.",
    );
    process.exit(1);
  }
  console.log(
    `Module boundaries OK: ${current.size} known crossing(s), none new.`,
  );
} else if (args.has("--json")) {
  console.log(JSON.stringify(summary(), null, 2));
} else {
  const s = summary();
  for (const [mod, m] of Object.entries(s.modules)) {
    const inSrc = m.inbound.filter((e) => !e.test);
    console.log(
      `${mod.padEnd(8)} ${String(m.lines).padStart(5)} lines  ` +
        `inbound ${inSrc.length} (+${m.inbound.length - inSrc.length} test)  ` +
        `internal symbols ${m.internalSymbols.length}  ` +
        `needs split: ${m.dependsOnSplit.join(", ") || "-"}`,
    );
  }
}
