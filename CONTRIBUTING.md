# Contributing

## Setup

```bash
npm ci          # Node 22 (CI pins 22; any recent Node works locally)
npm run typecheck
npm test        # behavior tests
npm run build   # dist/main.js with the dictionary embedded
npm run verify  # manifest / versions / bundle checks
```

If the official npm registry is unreachable, `npm ci --registry=<mirror>` works for installing — but do not commit a `package-lock.json` that points at a mirror (delete `node_modules/.package-lock.json` before regenerating it, or npm keeps the old URLs).

## Layout

```
src/
  main.ts                   plugin lifecycle, event wiring
  capture/dom.ts            DOM selection → block text + exact offsets
  capture/markdown.ts       editor / reading-view capture
  capture/webviewer.ts      Web Viewer menu integration (undocumented internals — isolated here)
  dictionary/               bundled ECDICT, Youdao adapter, shared lookup service
  collection/               record model, Markdown format, idempotent writer
  ui/                       lookup panel, settings tab
  i18n.ts, settings.ts      zh/en strings, defaults
assets/ecdict-core.json     bundled dictionary source asset (regenerable, provenance in DICTIONARY.md)
scripts/                    build-dict.py, verify-release.mjs, deploy-local.mjs
tests/run.ts                behavior tests (pure functions & record format)
```

## Conventions that matter

- **The page is data, the host is authority.** Anything coming out of a Web Viewer page is untrusted input: type-check it, bound its length, escape it before it reaches a note. `executeJavaScript` only ever runs one fixed read-only script, always with `userGesture=false`.
- **Do not compete with Obsidian for events.** The Web Viewer view stops propagation of its own context-menu event, so a later listener never runs. Extend `contextMenuItemsForSelection` on the Web Viewer class and restore it on unload.
- **Honesty over cleverness.** If a sentence cannot be captured, record 「未取得原句」 and let the user paste one — never fabricate context, never report an undo as done when nothing was removed.
- **Records are the source of truth.** Indexes are derived and rebuildable. Record blocks are append-only, written through `Vault.process()` behind a per-path queue; user edits are never rewritten.
- **Record format.** A record is a list item followed by a blank line and its block id on a separate line. Obsidian only binds a block id to a list item in that shape; changing it means updating `renderRecord`, `removeBlock`, `parseWords` and their tests together.
- **Dedup is occurrence-level**: same (source, sentence, selection) = one record; the same word elsewhere = a new record.
- UI strings go through `i18n.ts`. Record files keep their Chinese field names on purpose — they are the data format, not the UI.

## Regenerating the dictionary

```bash
# download https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip and unzip it
python scripts/build-dict.py stardict.db assets/ecdict-core.json
```

The script prints the SHA-256 of input and output. Update the table in [DICTIONARY.md](./DICTIONARY.md) with exactly those values.

## Deploying to a vault for testing

```bash
npm run build
node scripts/deploy-local.mjs --to /path/to/test-vault            # copy build output
node scripts/deploy-local.mjs --to /path/to/vault --prune         # also remove files left by 1.1.x
```

Use a **separate blank vault** for development and troubleshooting; keep your real vault on verified builds only. The script never touches `data.json`.

## What cannot be verified outside Obsidian

The unit tests cover pure logic only. Before any release, exercise the plugin inside Obsidian: right-click in the editor, in Reading view, on a Web Viewer page and in Reader mode, navigation between right-click and menu-click, two Web Viewer tabs, collect / undo / rebuild index, and that `[[file#^wp-xxxxxxxx]]` links actually jump to the record.

## Releasing

1. Update `CHANGELOG.md`, bump `version` in `package.json` **and** `manifest.json`, and add the entry to `versions.json` (version → `minAppVersion`).
2. Commit and push, then tag the commit with the bare version (`1.2.0`, no `v` prefix). CI builds and creates a **draft** release with `main.js`, `manifest.json`, `styles.css` and `SHA256SUMS.txt`.
3. Install the draft assets in a blank vault. When they pass, publish the release. Test builds are GitHub prereleases — never a suffix in `manifest.json`.
4. **Community directory** (first release only): sign in at [community.obsidian.md](https://community.obsidian.md) with an Obsidian account, connect the GitHub account, then *Plugins → New plugin* with the repository URL. The directory reads `manifest.json` from the default branch and runs an automated review; fix feedback with a new release and an incremented version. Later releases need no resubmission.

## Reporting bugs

Use the bug report template: Obsidian version, WordPeek version, OS, where it happened, steps, expected vs. actual — and for capture problems a **sanitized** made-up sample in the same shape as the real text. Please do not paste private notes or page content.
