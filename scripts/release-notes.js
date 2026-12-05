#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, for a GitHub Release body.
//
//   node scripts/release-notes.js v0.8.0 > notes.md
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
let end = lines.findIndex((l, i) => i > start && heading.test(l));
if (end === -1) end = lines.length;

// Drop the heading itself (the Release title carries the version) and
// surrounding blank lines.
const body = lines.slice(start + 1, end).join("\n").trim();
process.stdout.write(
  (body || "No notable changes.") +
    `\n\nFull changelog: https://github.com/meghjs/megh/blob/main/CHANGELOG.md\n`,
);
