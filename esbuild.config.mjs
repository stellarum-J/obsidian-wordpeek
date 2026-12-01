import esbuild from "esbuild";
import process from "process";

const mode = process.argv[2] ?? "dev"; // "production" | "dev" | "tests"

// The bundled dictionary ships inside main.js, so its license notice has to
// travel with every installed copy (MIT requires the notice in copies).
const banner = [
  "/* WordPeek (MIT) © 2026 Masino — https://github.com/stellarum-J/obsidian-wordpeek",
  " * Bundled dictionary data: ECDICT 1.0.28 — MIT License © 2017 Linwei",
  " * https://github.com/skywind3000/ECDICT — full notice: THIRD_PARTY_NOTICES.md",
  " */",
].join("\n");

const common = {
  bundle: true,
  external: ["obsidian", "electron"],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: mode === "production" ? false : "inline",
  treeShaking: true,
  minify: false,
  // The dictionary is full of Chinese glosses. Emitting them as UTF-8 keeps
  // the bundle near the size of the data itself; the default ASCII escaping
  // would turn every character into a six-byte \uXXXX sequence and push
  // main.js past the 5 MB that Obsidian Sync's standard plan can handle.
  charset: "utf8",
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
} else if (mode === "dev") {
  const context = await esbuild.context({
    ...common,
    entryPoints: ["src/main.ts"],
    outfile: "dist/main.js",
    banner: { js: banner },
  });
  await context.watch();
} else {
  await esbuild.build({
    ...common,
    entryPoints: ["src/main.ts"],
    outfile: "dist/main.js",
    banner: { js: banner },
  });
}
