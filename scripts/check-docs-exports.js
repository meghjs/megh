#!/usr/bin/env node
// Every public export is documented, or marked @internal or @deprecated: the
// public API is what the docs describe, and old names are in the upgrade guides. Run by `npm run docs:check`, after a build.
//
//   node scripts/check-docs-exports.js          fails on an undocumented export
//   node scripts/check-docs-exports.js --rows   prints table rows to start from
//
// Documented means the name is on a page in docs/content (upgrade guides don't
// count). An @internal export isn't part of the API: it can change or go in
// any release.
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const content = path.join(root, "docs", "content");
const packages = ["core", "orm", "ai", "oauth", "mcp"];

const docs = fs
  .readdirSync(content, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".md") && !path.basename(file).startsWith("upgrading"))
  .map((file) => fs.readFileSync(path.join(content, file), "utf8"))
  .join("\n");
const words = new Set(docs.match(/[\w$]+/g));

let missing = 0;
for (const name of packages) {
  const entry = path.join(root, "packages", name, "dist", "index.d.ts");
  if (!fs.existsSync(entry)) {
    console.error(`docs:check: @meghjs/${name} isn't built. Run: npm run build`);
    process.exit(2);
  }
  const program = ts.createProgram([entry], {
    skipLibCheck: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry);
  for (const exported of checker.getExportsOfModule(checker.getSymbolAtLocation(source))) {
    if (words.has(exported.name)) continue;
    const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    const tags = [...symbol.getJsDocTags(checker), ...exported.getJsDocTags(checker)];
    if (tags.some((tag) => tag.name === "internal" || tag.name === "deprecated")) continue;
    missing++;
    if (process.argv.includes("--rows")) {
      const text = ts.displayPartsToString(symbol.getDocumentationComment(checker)).replace(/\s+/g, " ");
      const kind =
        symbol.flags & ts.SymbolFlags.Class ? "class" : symbol.flags & ts.SymbolFlags.Function ? "function" : symbol.flags & ts.SymbolFlags.Value ? "const" : "type";
      console.log(`| \`${exported.name}\` | ${kind} | ${text.slice(0, 200)} |`);
    } else {
      console.error(`@meghjs/${name}: \`${exported.name}\` is exported but not documented.`);
    }
  }
}
if (missing && !process.argv.includes("--rows")) {
  console.error(`\n${missing} undocumented export(s). Add them to the docs (reference/api.md), or mark them @internal.`);
  process.exit(1);
}
if (!missing) console.log("docs:check: every public export is documented.");
