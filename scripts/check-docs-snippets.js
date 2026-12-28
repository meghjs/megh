#!/usr/bin/env node
// Type-checks the TypeScript code blocks in docs/content against the built
// packages, so an example that uses a method or an import that doesn't exist
// fails CI. Build the packages first (`npm run build`).
//
//   npm run docs:check                    every page
//   npm run docs:check -- advanced/mail   pages whose path contains the text
//
// Examples leave things out, so names from the reader's app (`User`,
// `invoice`) and packages that aren't installed here are ignored. What is
// reported: syntax errors, imports that @meghjs/* doesn't export, Megh names
// used without importing them (in a block that has imports), and wrong
// methods, options and arguments on Megh's types.
//
// Skip a block that can't compile on purpose with a comment on the line
// before it: <!-- no-check: reason -->
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const content = path.join(root, "docs", "content");
const packages = ["core", "orm", "ai", "oauth", "mcp"];
const only = process.argv[2];

for (const name of packages) {
  if (!fs.existsSync(path.join(root, "packages", name, "dist", "index.d.ts"))) {
    console.error(`docs:check: @meghjs/${name} isn't built. Run: npm run build`);
    process.exit(2);
  }
}

// Old upgrade guides show the API of their own version.
const pages = fs
  .readdirSync(content, { recursive: true })
  .map((file) => String(file).replace(/\\/g, "/"))
  .filter((file) => file.endsWith(".md") && !/\/upgrading-/.test(file))
  .filter((file) => !only || file.includes(only))
  .sort();

/** Virtual files: path → { text, page, line, offset } */
const snippets = new Map();
const virtualDir = path.join(root, "packages", "ai", ".docs-check").replace(/\\/g, "/");

const syntaxErrors = (text) =>
  ts.transpileModule(text, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  }).diagnostics.length;

/**
 * Examples show class members, object entries or decorators on their own.
 * Wrap those so they parse; everything stays on its line. `undefined` when no
 * form parses.
 */
const FORMS = [
  ["", ""],
  [";({ ", "\n});"],
  [";class Example { ", "\n}"],
  [";class Example { ", "\nexample() {} }"],
  [";(async function (this: any) { ", "\n});"],
];
function wrap(code) {
  const statements = /^(import|export|const|let) /m.test(code);
  const form = FORMS.find(
    ([before, after]) =>
      !(statements && before.includes("class")) &&
      !(before === ";({ " && /(^|\()\s*@\w/m.test(code)) &&
      syntaxErrors(before + code + after) === 0,
  );
  return form && form[0] + code + form[1].replace("\n", /\/\/[^\n]*$/.test(code) ? "\n" : " ");
}

/** The block as one module. A block that mixes forms is wrapped part by part. */
function toModule(code) {
  const whole = wrap(code);
  if (whole !== undefined) return whole + "\nexport {};";
  const parts = code.split(/\n(?=[ \t]*\n)/);
  const out = [];
  while (parts.length) {
    // The fewest parts that parse together: a blank line can be inside a class.
    let count = 1;
    let wrapped;
    for (; count <= parts.length; count++) {
      wrapped = wrap(parts.slice(0, count).join("\n") + "\n");
      if (wrapped !== undefined) break;
    }
    if (wrapped === undefined) return code + "\nexport {};";
    out.push(wrapped.replace(/\n([^\n]*)$/, "$1"));
    parts.splice(0, count);
  }
  return out.join("\n") + "\nexport {};";
}

for (const page of pages) {
  const lines = fs.readFileSync(path.join(content, page), "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const fence = /^(\s*)(```+)(?:ts|typescript)\b/.exec(lines[i]);
    if (!fence) continue;
    const start = i + 1;
    let end = start;
    while (end < lines.length && !lines[end].trim().startsWith(fence[2])) end++;
    const before = lines.slice(0, i).reverse().find((l) => l.trim() !== "");
    i = end;
    if (before && /<!--\s*no-check\b/.test(before)) continue;
    // `...` stands for code left out.
    const code = lines
      .slice(start, end)
      .join("\n")
      .replace(/\{ \.\.\. \}/g, "{       }")
      .replace(/^(\s*)\.\.\.\s*$/gm, "$1   ");
    const text = toModule(code);
    snippets.set(`${virtualDir}/${snippets.size}.ts`, {
      text,
      // Shows part of a class: its fields and constructor are left out.
      partial: !/^\s*import\s/m.test(code) || !text.startsWith(code),
      page,
      line: start + 1,
      imports: /^\s*import\s/m.test(code),
    });
  }
}

const globals = `${virtualDir}/globals.d.ts`;
const globalsText = `
import type { MeghApplication } from "@meghjs/core";
import "@meghjs/orm";
import "@meghjs/ai";
import "@meghjs/oauth";
declare global { const app: MeghApplication; }
`;

const options = {
  target: ts.ScriptTarget.ES2022,
  // No DOM: its `Comment`, `Report` and `Storage` would stand in for models.
  lib: ["lib.es2023.d.ts"],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  experimentalDecorators: true,
  emitDecoratorMetadata: true,
  esModuleInterop: true,
  skipLibCheck: true,
  noEmit: true,
  strict: true,
  strictPropertyInitialization: false,
  noImplicitAny: false,
  types: ["node"],
  typeRoots: [path.join(root, "node_modules", "@types")],
  paths: Object.fromEntries(
    packages.map((name) => [`@meghjs/${name}`, [path.join(root, "packages", name, "dist", "index.d.ts")]]),
  ),
};

const host = ts.createCompilerHost(options);
const normal = (file) => file.replace(/\\/g, "/");
const virtual = (file) => (normal(file) === globals ? globalsText : snippets.get(normal(file))?.text);
const { fileExists, readFile, getSourceFile, directoryExists } = host;
host.fileExists = (file) => virtual(file) !== undefined || fileExists(file);
host.readFile = (file) => virtual(file) ?? readFile(file);
host.directoryExists = (dir) => normal(dir) === virtualDir || directoryExists(dir);
host.getSourceFile = (file, target, ...rest) => {
  const text = virtual(file);
  return text === undefined ? getSourceFile(file, target, ...rest) : ts.createSourceFile(file, text, target, true);
};

const program = ts.createProgram([globals, ...snippets.keys()], options, host);
const checker = program.getTypeChecker();

const meghNames = new Set();
for (const name of packages) {
  const source = program.getSourceFile(path.join(root, "packages", name, "dist", "index.d.ts"));
  const symbol = source && checker.getSymbolAtLocation(source);
  if (symbol) for (const e of checker.getExportsOfModule(symbol)) meghNames.add(e.name);
}

const CANNOT_FIND_NAME = new Set([2304, 2552, 2503, 18004, 2693, 2662, 2663]);
// Not mistakes in an example: modules that aren't here, names declared twice
// to show alternatives, code with parts left out.
const IGNORED = new Set([
  2307, 2300, 2451, 2393, 2391, 2389, 2355, 2792, 7016, 2882, 2580, 2582, 2591, 2322, 18046, 18047, 18048, 2531, 2532,
  2683, 2564, 1375, 1378, 2801, 2774, 2741, 2739, 2355, 2366, 7030, 2454, 2416, 2420, 2440, 2528, 2323, 2484, 2395,
  // Test runner globals, and types that depend on a name that was ignored.
  2593, 2571, 2820, 1108,
]);

let failures = 0;
for (const [file, snippet] of snippets) {
  const source = program.getSourceFile(file);
  const syntax = program.getSyntacticDiagnostics(source);
  const diagnostics = syntax.length ? syntax.slice(0, 1) : program.getSemanticDiagnostics(source);
  for (const d of diagnostics) {
    if (!syntax.length) {
      if (IGNORED.has(d.code)) continue;
      if (CANNOT_FIND_NAME.has(d.code)) {
        const name = source.text.slice(d.start, d.start + d.length);
        if (!snippet.imports || !meghNames.has(name)) continue;
      }
      // A fragment doesn't show the fields of its class, or what it extends.
      const text = ts.flattenDiagnosticMessageText(d.messageText, " ");
      if (!snippet.imports && d.code === 2339 && /on type '(typeof .*|Example)'/.test(text)) continue;
      if (snippet.partial && source.text.slice(d.start - 5, d.start) === "this.") continue;
    }
    const { line } = source.getLineAndCharacterOfPosition(d.start ?? 0);
    const message = ts.flattenDiagnosticMessageText(d.messageText, " ").replace(/\s+/g, " ").slice(0, 300);
    console.error(`docs/content/${snippet.page}:${snippet.line + line}  TS${d.code}: ${message}`);
    failures++;
  }
}

if (failures) {
  console.error(`\n${failures} problem(s) in ${snippets.size} snippets.`);
  process.exit(1);
}
console.log(`docs:check: ${snippets.size} snippets on ${pages.length} pages are fine.`);
