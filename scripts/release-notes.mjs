#!/usr/bin/env node
/**
 * Print the CHANGELOG.md section of one version, for use as the body of a
 * GitHub release:
 *
 *   node scripts/release-notes.mjs 1.2.1 > dist/RELEASE_NOTES.md
 *
 * A release without notes earns a recommendation in the community
 * directory's automated review, and hand-written notes drift from the
 * changelog — so the changelog is the single source.
 */
import fs from "node:fs";
import process from "node:process";

const version = process.argv[2];
if (!version) {
  console.error("usage: node scripts/release-notes.mjs <x.y.z>");
  process.exit(1);
}

const lines = fs.readFileSync("CHANGELOG.md", "utf8").split(/\r?\n/);
const start = lines.findIndex((l) => l.trim() === `## ${version}`);
if (start < 0) {
  console.error(`CHANGELOG.md has no section "## ${version}"`);
  process.exit(1);
}
let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
if (end < 0) end = lines.length;

const body = lines
  .slice(start + 1, end)
  .join("\n")
  .trim();
if (!body) {
  console.error(`The changelog section for ${version} is empty`);
  process.exit(1);
}
process.stdout.write(`${body}\n`);
