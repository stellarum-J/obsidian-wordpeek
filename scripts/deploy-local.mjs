#!/usr/bin/env node
/**
 * Copy a verified build into a vault's plugin directory.
 * Usage: node scripts/deploy-local.mjs --to <vaultRoot>
 * Preserves the vault's data.json (settings) — only build output + docs are copied.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const argv = process.argv.slice(2);
const to = argv.includes("--to") ? argv[argv.indexOf("--to") + 1] : "";
if (!to) {
  console.error("用法: node scripts/deploy-local.mjs --to <库根目录>");
  console.error("正式库只应部署经过验证的版本；开发测试请使用独立的空白库。");
  process.exit(1);
}

const target = path.join(to, ".obsidian", "plugins", "wordpeek");
fs.mkdirSync(target, { recursive: true });
const files = ["dist/main.js", "manifest.json", "styles.css", "versions.json", "README.md", "LICENSE"];
for (const f of files) {
  if (!fs.existsSync(f)) {
    console.error("缺少构建产物:", f);
    process.exit(1);
  }
  fs.copyFileSync(f, path.join(target, path.basename(f)));
}
console.log("已部署到", target);
