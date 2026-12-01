# WordPeek

Look up English words and phrases as you read, and save the original context and source to Markdown in your vault.

> **Status:** verified inside Obsidian 1.10.6 on Windows, and submitted to the Obsidian community directory — its automated review is being addressed. Until the plugin is listed, install it manually.

中文说明：[README.zh-CN.md](./README.zh-CN.md)

## What it does

1. **Select** a word or phrase, right-click, choose **Look up**.
   - In a note's editor (Live Preview / source mode) the item is added to the normal context menu.
   - On a web page in Obsidian's built-in browser (Web Viewer) the item is added to the page's native context menu, in page mode and in Reader mode. This part is experimental and off by default — see [Built-in browser support](#built-in-browser-support-experimental).
2. A compact panel shows phonetics, the definitions, the base form the lookup was resolved through, the dictionary source, and the **sentence the word came from** (editable).
3. Click a definition to mark it as the sense in this context. If you do not, the record says so honestly: *dictionary default, context sense unconfirmed*.
4. **Collect sentence** appends the usage to a Markdown note for that source article. Nothing else moves — the page keeps its scroll position.

Looking up without collecting never touches your notes.

### Looking up is offline first

A bundled ECDICT subset (57,841 entries with phonetics and Chinese glosses) answers locally. Words the subset does not list are resolved through rule-guessed base forms (`pumas → puma`, `wolves → wolf`, `running → run`); the base form is shown in the panel so the guess is visible. An optional Youdao fallback covers what the dictionary does not know. No API key, no account.

### Collecting records an occurrence, in plain Markdown

```markdown
- **trade-off** — 权衡；取舍
	- 原句：A lighter frame involves a trade-off between weight and stiffness.
	- 释义：词典释义，语境义未确认（ECDICT 1.0.28）
	- 查询：trade-off（原形候选：—）
	- 来源：[Sample engineering article](https://example.org/sample)
	- 采集：2026-11-17 13:00
	- 备注：

  ^wp-a1b2c3d4
```

*(The example is self-written.)*

- **One file per source article**, so the words you met in one piece stay together.
- **The sentence is the real one.** It is taken from the selection's exact position in its paragraph — a word that occurs twice is still resolved correctly, and decimals or abbreviations do not cut the sentence short. When no sentence can be captured (PDF, canvas, cross-origin frame) the record says `未取得原句` and you can paste one. WordPeek never invents an example.
- **Deduplication is per occurrence.** The same spot collected twice is written once. The same word in another sentence is a new, legitimate record.
- **Every record has a stable block id**, and a rebuildable index links each word back to its records.
- After collecting you get **Undo** (removes only the untouched record it just wrote) and **Open record** (in a new tab).

## Installation

Not yet in the community directory.

- **Manual:** create `<vault>/.obsidian/plugins/wordpeek/` and copy `main.js`, `manifest.json` and `styles.css` into it, then enable *WordPeek* under Settings → Community plugins. The dictionary is embedded in `main.js` — there is nothing else to copy.
- **BRAT:** add this repository as a beta plugin.

## Usage

| Where | How |
|---|---|
| Editor (Live Preview / source mode) | Select → right-click → **Look up** |
| Reading view | Off by default. Turn on *Right-click lookup in Reading view* in the settings (it replaces the default menu for selections), or use the command |
| Web Viewer, page mode | Select → right-click → **Look up** in the native menu (enable in settings first) |
| Web Viewer, Reader mode | Same |
| Anywhere | Command palette: **WordPeek: Look up selected text** / **Look up selection in built-in browser** — bind a hotkey |

Commands: *Look up selected text*, *Look up selection in built-in browser*, *Rebuild vocabulary index*.

## Where the data lives

```text
<collection folder>/                 default: WordPeek
  词汇索引.md                         rebuildable index — word → record blocks
  记录/
    <page title>--<fingerprint>.md    one file per source article
```

Record files are the single source of truth and are yours to edit. The index is derived and can be rebuilt at any time. Everything is plain Markdown: uninstalling the plugin leaves your records readable.

## Settings

| Setting | Default | Description |
|---|---|---|
| Collection folder | `WordPeek` | Records go to `<folder>/记录/`; folders are created on demand |
| Prefer bundled dictionary | on | Local lookup first, online only for misses |
| Youdao online fallback | on | Sends only the queried word. Unofficial endpoint without stability guarantees — turn it off any time |
| Built-in browser lookup | **off** | Experimental; opt in explicitly |
| Right-click lookup in Reading view | off | Replaces the default context menu for selections in Reading view |
| Append date to entries | off | Adds `（YYYY-MM-DD）` after the definition |

## Platform support

**Desktop only** (Windows, macOS, Linux). The built-in browser integration uses Electron's `<webview>` element, which exists only on desktop, so `isDesktopOnly` is set. Collected notes are ordinary Markdown and read fine on mobile.

Verified inside Obsidian on: **1.10.6 (Windows)**. `minAppVersion` is 1.9.0, when the Web Viewer was introduced. On Obsidian 1.13 and later the settings tab uses the declarative settings API; that path has not been exercised by the author yet — reports are welcome.

## Built-in browser support (experimental)

Obsidian does not offer a plugin API for the Web Viewer. WordPeek adds its menu item by extending the method Obsidian's Web Viewer view uses to build its own context menu. This relies on undocumented internals:

- When an Obsidian update changes them, the menu item stops appearing. Note lookups and all collected records are unaffected, and the command-palette lookup keeps working.
- The page is only ever **read**. A fixed script extracts the selected text, its paragraph, the page title and the URL — it never runs page-provided code, and nothing is left behind in the page.
- The context is frozen at the moment you right-click, so a navigation between right-click and menu-click cannot substitute another page's text.

Not captured: pop-up windows, PDFs, canvas text and cross-origin frames — the panel then reports that no sentence was captured.

## Network use

With the default settings, a word missing from the bundled dictionary is sent to **Youdao Dictionary** (`https://dict.youdao.com/jsonapi`) — only the queried word or phrase, never your sentence, URL or notes. The request comes from your machine directly. Turn *Youdao online fallback* off for a fully offline plugin.

## Privacy

No API keys, no accounts, no telemetry. Everything else stays on your machine.

## Bundled dictionary

Generated from [ECDICT](https://github.com/skywind3000/ECDICT) 1.0.28 (MIT): the exam word lists (中考 / 高考 / CET-4 / CET-6 / 考研 / TOEFL / IELTS / GRE) plus the 60,000 most frequent words, Chinese gloss preferred. The subset is embedded in `main.js` as a string and parsed on the first lookup, so startup does not pay for it. Upstream version, generation rules and SHA-256 hashes: [DICTIONARY.md](./DICTIONARY.md).

## Known limitations

- Lookups cover **words and phrases up to 12 words**. There is no sentence translation.
- Base forms are guessed by rules. An exact dictionary entry always wins, but a word missing from the subset can resolve to another part of speech (`lives` → *life*). The panel shows the base form it used.
- `Vault.process()` is atomic on one device only. When two devices append to the same record file, git merges them like any other notes; a file that still contains conflict markers is left untouched until you resolve it.
- Youdao's endpoint is unofficial. If it changes, only the online fallback degrades.

## Development

```bash
npm ci
npm run lint       # the rule set of the community directory's automated review
npm run typecheck
npm test          # behavior tests for sentence capture, record format, dedupe, undo
npm run build     # dist/main.js with the dictionary embedded
npm run verify    # manifest / versions / bundle size and contents
node scripts/deploy-local.mjs --to <vaultRoot>   # copy a build into a vault; never touches data.json
```

Layout, conventions and the release process: [CONTRIBUTING.md](./CONTRIBUTING.md). CI runs lint → typecheck → tests → build → release checks on every push and pull request; pushing a tag like `1.2.1` builds a **draft** GitHub release with the three install assets, their provenance attestation and notes from the changelog.

## License

[MIT](./LICENSE) © 2026 Masino. The bundled dictionary data is © its upstream authors under MIT — see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
