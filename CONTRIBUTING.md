# Contributing

## Setup

```bash
npm ci            # Node 22 (CI pins 22; any recent Node works locally)
npm run lint      # the rule set the community directory's automated review runs
npm run typecheck
npm test          # behavior tests
npm run build     # dist/main.js with the dictionary embedded
npm run verify    # manifest / versions / bundle size and contents
```

Lint uses `eslint-plugin-obsidianmd` — the same rules the directory's automated review applies. Run it before pushing instead of finding out through a failed review.

`package-lock.json` must point at `registry.npmjs.org`. If you install through a mirror, delete `node_modules/.package-lock.json` before regenerating the lockfile, or npm keeps the mirror's URLs.

## Layout

```
src/
  main.ts                   plugin lifecycle, event wiring
  capture/dom.ts            DOM selection → block text + exact offsets
  capture/markdown.ts       editor / reading-view capture
  capture/webviewer.ts      Web Viewer menu integration (undocumented internals — isolated here)
  dictionary/               bundled ECDICT, Youdao adapter and response parser, shared lookup service
  collection/               record model, Markdown format, idempotent writer
  ui/                       lookup panel, settings tab
  i18n.ts, settings.ts      zh/en strings, settings and their loader
assets/ecdict-core.json     bundled dictionary source asset (regenerable, provenance in DICTIONARY.md)
scripts/                    build-dict.py, verify-release.mjs, release-notes.mjs, deploy-local.mjs
tests/run.ts                behavior tests (pure functions & record format)
```

## Conventions that matter

- **The page is data, the host is authority.** Anything coming out of a Web Viewer page — or from Youdao — is untrusted input: keep it `unknown`, check it, bound its length, escape it before it reaches a note. `executeJavaScript` only ever runs one fixed read-only script, always with `userGesture=false`.
- **Do not compete with Obsidian for events.** The Web Viewer view stops propagation of its own context-menu event, so a later listener never runs. Extend `contextMenuItemsForSelection` on the Web Viewer class and restore it on unload.
- **No `any`.** The undocumented internals are described by small structural types in `capture/webviewer.ts`; every field is checked before use. The lint config rejects `any`.
- **Popout windows.** Never use the `document` global for anything that should also work in a popout: go through the node's `ownerDocument`, or register a listener per window (`window-open`).
- **Honesty over cleverness.** If a sentence cannot be captured, record 「未取得原句」 and let the user paste one — never fabricate context, never report an undo as done when nothing was removed.
- **Records are the source of truth.** Indexes are derived and rebuildable. Record blocks are append-only, written through `Vault.process()` behind a per-path queue; user edits are never rewritten. Deleting goes through `FileManager.trashFile()`.
- **Only the collection folder is listed.** Never call `vault.getFiles()` / `getMarkdownFiles()`: walk the folder's `children` instead.
- **Record format.** A record is a list item followed by a blank line and its block id on a separate line. Obsidian only binds a block id to a list item in that shape; changing it means updating `renderRecord`, `removeBlock`, `parseWords` and their tests together.
- **Dedup is occurrence-level**: same (source, sentence, selection) = one record; the same word elsewhere = a new record.
- **Settings are plain data.** Nothing may depend on a callback running when a setting changes — consumers read the value when they are used. That is what keeps the declarative settings tab to plain controls. `display()` (Obsidian < 1.13) and `getSettingDefinitions()` (1.13+) must stay in sync.
- **Keep `main.js` under 5 MB.** The dictionary is emitted as UTF-8 (`charset: "utf8"` in the esbuild config); ASCII escaping would push the file past what Obsidian Sync's standard plan can sync. `npm run verify` fails if the bundle is too large or not UTF-8.
- UI strings go through `i18n.ts`. Record files keep their Chinese field names on purpose — they are the data format, not the UI.

## Regenerating the dictionary

```bash
# download https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip and unzip it
python scripts/build-dict.py stardict.db assets/ecdict-core.json
```

The script prints the SHA-256 of input and output. Update the table in [DICTIONARY.md](./DICTIONARY.md) with exactly those values, then check that the bundle still passes `npm run verify`.

## Deploying to a vault for testing

```bash
npm run build
node scripts/deploy-local.mjs --to /path/to/test-vault            # copy build output
node scripts/deploy-local.mjs --to /path/to/vault --prune         # also remove files left by 1.1.x
```

Use a **separate blank vault** for development and troubleshooting; keep your real vault on verified builds only. The script never touches `data.json`.

## What cannot be verified outside Obsidian

The unit tests cover pure logic only. Before any release, exercise the plugin inside Obsidian: right-click in the editor, in Reading view, on a Web Viewer page and in Reader mode, navigation between right-click and menu-click, two Web Viewer tabs, collect / undo / rebuild index, and that `[[file#^wp-xxxxxxxx]]` links actually jump to the record.

Two paths need extra attention because the author could not exercise them on Obsidian 1.10.6: the declarative settings tab (1.13+) and popout windows. Reports are welcome.

## Releasing

1. Write the `## x.y.z` section in `CHANGELOG.md` — it becomes the release notes. Bump `version` in `package.json` **and** `manifest.json`, and add the entry to `versions.json` (version → `minAppVersion`).
2. `npm run lint && npm run typecheck && npm test && npm run build && npm run verify`.
3. Commit and push, then tag the commit with the bare version (`1.2.1`, no `v` prefix). CI builds and creates a **draft** release with `main.js`, `manifest.json` and `styles.css` — the only files Obsidian downloads — plus a provenance attestation for the assets and the changelog notes. No other files are attached.
4. Install the draft assets in a blank vault. When they pass, publish the release. Test builds are GitHub prereleases — never a suffix in `manifest.json`.
5. **Community directory.** The first release has to be submitted once at [community.obsidian.md](https://community.obsidian.md) (sign in, connect GitHub, *Plugins → New plugin*). Every later release is scanned automatically; address review findings with a new release and an incremented version.

## Reporting bugs

Use the bug report template: Obsidian version, WordPeek version, OS, where it happened, steps, expected vs. actual — and for capture problems a **sanitized** made-up sample in the same shape as the real text. Please do not paste private notes or page content.
