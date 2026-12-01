# Changelog

Versions before 1.2.0 were used only in a single private vault and never published.

## 1.2.1

Addresses the community directory's automated review of 1.2.0. No feature changes.

- **Settings tab.** The heading is rendered with `Setting.setHeading()` (the review's one blocking error). On Obsidian 1.13 and later the tab is also defined declaratively, so its settings show up in the global settings search; older versions keep the imperative tab.
- **Smaller install file.** `main.js` went from 6.5 MB to 4.2 MB: the bundled dictionary is emitted as UTF-8 instead of escaped ASCII, which keeps the file below the 5 MB that Obsidian Sync's standard plan can sync.
- **Undo respects the trash.** Removing the last record of a file moves that file to the user's trash (`FileManager.trashFile`) instead of deleting it outright.
- **No vault-wide file listing.** The plugin only looks inside its own collection folder when it resolves a record file or rebuilds the index.
- **Popout windows.** The Reading view context-menu listener is registered per window, and the selection is read from the window the click happened in.
- **Robust settings.** A `data.json` with values of the wrong type can no longer break the plugin; such values fall back to the defaults. Settings became plain data — turning the built-in browser lookup on or off takes effect at the next right-click.
- **Typing.** The remaining `any` is gone from the Web Viewer integration and the Youdao parser; page and API responses are validated as unknown data.
- **Project.** The lint rule set of the directory's review (`eslint-plugin-obsidianmd`) runs locally and in CI. The `builtin-modules` dependency is gone. Releases carry provenance attestations and release notes taken from this changelog, and no longer attach files Obsidian would not download.

## 1.2.0

First public release. Collected records now preserve *where you met the word*.

### Added

- **Per-source collection notes.** *Collect sentence* stores the selected word, its original sentence, the page title and URL, the dictionary source, the sense-confirmation status, the capture time and a stable block id (`^wp-xxxxxxxx`) — one Markdown file per source article.
- **Rebuildable 词汇索引** (word → record blocks) via *Rebuild vocabulary index*. Record files remain the single source of truth.
- **Occurrence-level deduplication.** Identical (source, sentence, selection) is written once; the same word in another sentence is a new record.
- **Editable sentence snapshot.** A failed capture is reported as 「未取得原句」 and can be pasted — never fabricated.
- **Sense confirmation.** Click a definition to mark it as the sense in this context; otherwise the record says 「词典释义，语境义未确认」.
- **Undo** after collecting (removes only the untouched record it just wrote) and **Open record** (in a new tab).
- Optional date suffix on entries; the Youdao fallback can be switched off for a fully offline plugin.

### Changed

- **Built-in browser:** the lookup item is added to the Web Viewer's native context menu, in page mode and in Reader mode. The page is only read (one fixed extraction script, `userGesture=false`), the context is frozen at right-click, and nothing is left inside the page. Off by default.
- **Reading view:** right-click lookup is opt-in, because it replaces the default context menu.
- **Sentence capture** uses the selection's exact position, so a word that occurs twice is resolved correctly; decimals and common abbreviations no longer cut the sentence short.
- **Desktop only** (`isDesktopOnly: true`): the Web Viewer integration uses Electron's webview element. `minAppVersion` 1.4.0 → 1.9.0.
- The bundled ECDICT dictionary is embedded in `main.js` and parsed on first lookup — the three install files are enough.
- The base form used for a lookup is shown in the panel and stored with the record.
- Source URLs are normalized (http/https only, tracking parameters removed) and escaped before they enter a record; page-provided text cannot smuggle markdown or block ids into notes.
- A record file that still contains git conflict markers is never written to; the save is reported as paused.

### Internal

- TypeScript + esbuild rewrite of the 1.1.x single-file plugin, behavior tests, CI and a draft-release pipeline.

## 1.1.2

- Lookup modal: plain 关闭 / 收录 buttons.

## 1.1.1

- Single right-click item; fixed checkbox rendering (`createEl` ignores `type`).

## 1.1.0

- Bundled offline ECDICT dictionary with rule-based base forms; session-cached online fallback; data source shown in the panel.

## 1.0.0

- First version: right-click lookup in editor and reading view, experimental Web Viewer support, markdown vocabulary collection as a simple list.
