#!/usr/bin/env node
/**
 * Pre-release checks. CI runs this after the build on every push; tag builds
 * additionally check that the tag matches the manifest version.
 *
 *   node scripts/verify-release.mjs            # local / CI
 *   TAG=1.2.0 node scripts/verify-release.mjs  # release build
 *
 * Mirrors the Obsidian community directory rules: x.y.z version, manifest at
 * the repository root, versions.json entry, install assets present, and
 * nothing private shipped by accident.
 */
import fs from "node:fs";
import crypto from "node:crypto";

const read = (f) => fs.readFileSync(f, "utf8");
const exists = (f) => fs.existsSync(f);
let failed = false;
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  failed = true;
};

const manifest = JSON.parse(read("manifest.json"));
const pkg = JSON.parse(read("package.json"));
const versions = JSON.parse(read("versions.json"));

// --- manifest (see docs.obsidian.md: Reference/Manifest) ---
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) fail(`manifest.version "${manifest.version}" is not x.y.z`);
if (!/^[a-z-]+$/.test(manifest.id)) fail(`manifest.id "${manifest.id}" must be lowercase letters and hyphens`);
if (/obsidian/.test(manifest.id)) fail("manifest.id must not contain 'obsidian'");
if (manifest.id.endsWith("plugin")) fail("manifest.id must not end with 'plugin'");
if (manifest.description.length > 250) fail(`manifest.description is ${manifest.description.length} chars (max 250)`);
if (!manifest.description.endsWith(".")) fail("manifest.description must end with a period");
if (/[^\x20-\x7E]/.test(manifest.description)) fail("manifest.description must be plain ASCII (no emoji or special characters)");
if (typeof manifest.isDesktopOnly !== "boolean") fail("manifest.isDesktopOnly must be set");

// --- version consistency ---
if (manifest.version !== pkg.version) fail(`manifest.version ${manifest.version} != package.json version ${pkg.version}`);
if (!versions[manifest.version]) fail(`versions.json has no entry for ${manifest.version}`);
else if (versions[manifest.version] !== manifest.minAppVersion)
  fail(`versions.json maps ${manifest.version} to ${versions[manifest.version]}, manifest says ${manifest.minAppVersion}`);
const tag = process.env.TAG;
if (tag && tag !== manifest.version) fail(`git tag "${tag}" != manifest.version "${manifest.version}"`);

// --- files the directory requires at the repository root ---
for (const f of ["README.md", "LICENSE", "manifest.json", "styles.css"]) {
  if (!exists(f)) fail(`missing ${f}`);
}

// --- install assets produced by this build ---
const bundle = "dist/main.js";
if (!exists(bundle)) fail("dist/main.js missing — run the build first");
else {
  const js = read(bundle);
  // the dictionary is embedded, so a tiny bundle means it was dropped
  if (js.length < 1_000_000) fail(`dist/main.js is only ${js.length} bytes — bundled dictionary missing?`);
  if (!js.includes("ECDICT 1.0.28")) fail("dist/main.js does not carry the dictionary marker");
  const sha = crypto.createHash("sha256").update(fs.readFileSync(bundle)).digest("hex");
  console.log(`✓ dist/main.js ${js.length} bytes  sha256 ${sha}`);
}

// --- nothing private may ship ---
for (const f of ["data.json", ".env"]) {
  if (exists(f)) fail(`${f} must not be part of the repository`);
}

if (failed) process.exit(1);
console.log(`✓ manifest ${manifest.id}@${manifest.version} (minAppVersion ${manifest.minAppVersion})`);
