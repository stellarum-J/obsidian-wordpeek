import esbuild from "esbuild";
import builtins from "builtin-modules";
import process from "process";

const mode = process.argv[2] ?? "dev"; // "production" | "dev" | "tests"

const common = {
  bundle: true,
  external: ["obsidian", "electron", ...builtins],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: mode === "production" ? false : "inline",
  treeShaking: true,
  minify: false,
  // the bundled dictionary is inlined as a JSON *string* and parsed lazily on
  // first lookup, so Obsidian startup never pays the parse cost
  loader: { ".json": "text" },
};

if (mode === "tests") {
  await esbuild.build({
    ...common,
    platform: "node",
    entryPoints: ["tests/run.ts"],
    outfile: "dist/tests.js",
  });
} else {
  const context = await esbuild.context({
    ...common,
    entryPoints: ["src/main.ts"],
    outfile: "dist/main.js",
    // the bundled dictionary ships inside this file, so its license notice
    // travels with every installed copy (MIT requires the notice in copies)
    banner: {
      js:
        "/* WordPeek (MIT) © 2026 Masino — https://github.com/…/obsidian-wordpeek\n" +
        " * Bundled dictionary data: ECDICT 1.0.28 — MIT License © 2017 Linwei\n" +
        " * https://github.com/skywind3000/ECDICT — full notice: THIRD_PARTY_NOTICES.md\n" +
        " */",
    },
  });
  if (mode === "production") {
    await context.rebuild();
    await context.dispose();
  } else {
    await context.watch();
  }
}
