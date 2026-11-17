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
    banner: { js: "/* WordPeek — bundled by esbuild. Source: obsidian-wordpeek (MIT) */" },
  });
  if (mode === "production") {
    await context.rebuild();
    await context.dispose();
  } else {
    await context.watch();
  }
}
