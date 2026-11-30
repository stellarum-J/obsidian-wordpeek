#!/usr/bin/env node
/**
 * Copy a build into a vault's plugin directory.
 *
 *   node scripts/deploy-local.mjs --to <vaultRoot> [--prune]
 *
 * Copies the install assets (built main.js, manifest.json, styles.css) plus
 * versions.json and the docs. Never touches the vault's data.json (settings).
 *
 * --prune also removes files that older versions left behind (the standalone
 * dictionary asset and the build script that shipped with 1.1.x). Only use it
 * on a vault you intend to upgrade; nothing else in the vault is touched.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const argv = process.argv.slice(2);
const to = argv.includes("--to") ? argv[argv.indexOf("--to") + 1] : "";
const prune = argv.includes("--prune");
if (!to) {
  console.error("用法: node scripts/deploy-local.mjs --to <vaultRoot> [--prune]");
  console.error("正式库只应部署经过验证的版本；开发测试请使用独立的空白库。");
  process.exit(1);
}

const target = path.join(to, ".obsidian", "plugins", "wordpeek");
const files = [
  ["dist/main.js", "main.js"],
  ["manifest.json", "manifest.json"],
  ["styles.css", "styles.css"],
  ["versions.json", "versions.json"],
  ["README.md", "README.md"],
  ["LICENSE", "LICENSE"],
];
for (const [src] of files) {
  if (!fs.existsSync(src)) {
    console.error("缺少构建产物:", src);
    process.exit(1);
  }
}
fs.mkdirSync(target, { recursive: true });
for (const [src, dest] of files) fs.copyFileSync(src, path.join(target, dest));

if (prune) {
  for (const stale of ["ecdict-core.json", "scripts/build-dict.py"]) {
    const p = path.join(target, stale);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log("已移除旧版遗留:", path.relative(to, p));
    }
  }
  const scriptsDir = path.join(target, "scripts");
  if (fs.existsSync(scriptsDir) && fs.readdirSync(scriptsDir).length === 0) {
    fs.rmdirSync(scriptsDir);
  }
}

console.log("已部署到", target);
