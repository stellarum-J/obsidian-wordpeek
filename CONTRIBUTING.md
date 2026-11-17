# Contributing

## Setup

```bash
npm ci          # Node 22 (CI pins 22; any recent Node works locally)
npm test        # behavior tests
npm run build   # dist/main.js with the dictionary embedded
```

> Network note for CN environments: use `npm ci --registry=https://registry.npmmirror.com` if the official registry fails.

## Layout

```
src/
  main.ts                 plugin lifecycle, event wiring
  capture/webviewer.ts    desktop Web Viewer capture (undocumented APIs — isolated here)
  capture/markdown.ts     editor / reading-view capture
  dictionary/             bundled ECDICT + Youdao adapter + shared service
  collection/             record model, Markdown format, idempotent repository
  ui/                     lookup panel, settings tab
  i18n.ts, settings.ts    zh/en strings, defaults
assets/ecdict-core.json   bundled dictionary source asset (regenerable)
scripts/                  deploy to a vault; regenerate dictionary
tests/run.ts              behavior tests (pure functions & record format)
```

## Conventions that matter

- **The page is data, the host is authority.** Anything injected into a Web Viewer page must be read-only and must never become a command channel; user intent always originates from host UI. `executeJavaScript` is always called with `userGesture=false`.
- **Honesty over cleverness.** If a sentence cannot be extracted, record "未取得原句" and let the user paste one — never fabricate context.
- **Records are the source of truth.** Indexes are derived and rebuildable; the parser must not reorder or rewrite user-edited content. Block writes are append-only through `Vault.process()` behind a per-path queue.
- **Dedup is occurrence-level**: same (source, sentence, selection) = one record; same word elsewhere = new record.
- Undocumented APIs stay inside `src/capture/webviewer.ts` and remain opt-in (default off).

## Regenerating the dictionary

```bash
# download https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip and unzip
python scripts/build-dict.py stardict.db assets/ecdict-core.json
```

The script prints SHA-256 of input and output — paste both into [DICTIONARY.md](./DICTIONARY.md) together with the upstream release tag.

## Deploying to a vault for testing

```bash
npm run build
node scripts/deploy-local.mjs --to /path/to/test-vault
```

Use a **separate blank vault** for development and troubleshooting; keep your production vault on verified releases only. The script never touches `data.json`.

## Releasing

1. Update `CHANGELOG.md`, bump `version` in `package.json` **and** `manifest.json`, add the entry to `versions.json` (tag ↔ `minAppVersion`).
2. Tag the commit with the bare version (`1.2.0`, no `v` prefix). CI builds and creates a **draft** release with `main.js`, `manifest.json`, `styles.css`, `ecdict-core.json`.
3. Test the draft assets in a blank vault, then publish the release. Test builds should use GitHub prereleases, never extra suffixes in `manifest.json`.
4. Community-store submission is a separate milestone — re-check the current process at docs.obsidian.md when you get there, and re-verify `minAppVersion` against actually tested versions.

## Reporting bugs

Include: Obsidian version, OS, the surface (markdown note / Web Viewer), steps to reproduce, and — for capture issues — a **sanitized** excerpt of the page text (no private content).
