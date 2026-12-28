#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, for a GitHub Release body.
//
//   node scripts/release-notes.js v0.8.0 > notes.md
//   node scripts/release-notes.js v0.10.6 v0.10.3   also 0.10.5 and 0.10.4
//
// The second version is the last one published. Stable versions between the two
// were tagged without a Release ([tag only]), so their sections are added.
//
// lerna writes each version as "# [x.y.z](compare-url) (date)" for minor
// releases and "## [x.y.z](...)" for patches. The section runs until the next
// version heading. Exits 1 if the version has no section.
const fs = require("fs");
const path = require("path");

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: node scripts/release-notes.js <version or tag>");
  process.exit(2);
}
const version = arg.replace(/^v/, "");
const changelog = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
const lines = changelog.split(/\r?\n/);

const heading = /^#{1,2} \[([^\]]+)\]/;
const start = lines.findIndex((l) => heading.exec(l)?.[1] === version);
if (start === -1) {
  console.error(`No CHANGELOG.md section for ${version}.`);
  process.exit(1);
}
/** The section whose heading is at `from`, without the heading and blank lines. */
function section(from) {
  let end = lines.findIndex((l, i) => i > from && heading.test(l));
  if (end === -1) end = lines.length;
  return lines.slice(from + 1, end).join("\n").trim();
}

// The Release title carries the version, so its own section has no heading.
let body = section(start);

const since = process.argv[3]?.replace(/^v/, "");
const stable = (v) => !v.includes("-");
if (since && since !== version && stable(version)) {
  const later = lines
    .map((l, i) => ({ version: heading.exec(l)?.[1], i }))
    .filter((h) => h.version && h.i > start);
  const last = later.findIndex((h) => h.version === since);
  for (const h of later.slice(0, Math.max(last, 0)).filter((h) => stable(h.version))) {
    const text = section(h.i);
    if (text) body += `\n\n## Also new: ${h.version} (not published on its own)\n\n${text}`;
  }
}
body = body.trim();
process.stdout.write(
  (body || "No notable changes.") +
    `\n\nFull changelog: https://github.com/meghjs/megh/blob/main/CHANGELOG.md\n`,
);
