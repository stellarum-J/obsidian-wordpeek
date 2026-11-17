# WordPeek

Look up English words and phrases as you read, and save the original context and source to Markdown in your vault.

**Offline-first.** A bundled ECDICT subset (57.8k entries with phonetics and Chinese glosses) answers in milliseconds with zero network traffic; Youdao covers whatever it doesn't know. Collecting a word freezes its original sentence, page title and URL into a per-article Markdown note — so you can find your way back to where you met it.

> 中文文档：[README.zh-CN.md](./README.zh-CN.md)

## How it works

1. **Select** a word or phrase — in a markdown note (Live Preview / Reading view), or on a webpage in Obsidian's built-in browser (desktop).
2. **Right-click → 📖 查词释义** (or use the command / hotkey).
3. A compact panel shows phonetics, definitions and the **captured original sentence** (editable). Click a definition to mark it as the sense for this context, or leave it as "dictionary default, context sense unconfirmed".
4. **收录原句** appends a usage record to the note for that source article — no navigation, no interruption:

   ```markdown
   - **trade-off** — 权衡；取舍
     - 原句：A lighter frame involves a trade-off between weight and stiffness.
     - 释义：用户确认（ECDICT 1.0.28）
     - 查询：trade-off（原形候选：—）
     - 来源：[Sample engineering article](https://example.org/sample)
     - 采集：2026-11-17 13:00
     - 备注：
     ^wp-a1b2c3d4
   ```

Each source article gets **one file** (title-slug + URL fingerprint), so reviewing after reading is natural and notes never explode into fragments. A rebuildable **词汇索引** links every word back to its exact record block. Duplicate protection is per *occurrence*: double-clicking saves once; the same word in another sentence is a new, legitimate record.

Looking up without collecting never touches your notes.

## Installation

Not yet in the official community store.

- **Manual**: copy `main.js`, `manifest.json`, `styles.css` into `<vault>/.obsidian/plugins/wordpeek/`, then enable *WordPeek* in Settings → Community plugins. The dictionary is embedded in `main.js` — nothing else to copy.
- **BRAT**: add this repository (once published).

## Settings

| Setting | Default | Description |
|---|---|---|
| Collection folder | `WordPeek` | Records live under `<folder>/记录/`, with 词汇索引.md at the top level; folders are created on demand |
| Prefer bundled dictionary | on | Local ECDICT first, online only for misses |
| Youdao online fallback | on | Sends only the queried word; unofficial public endpoint, no stability guarantee — can be turned off |
| Built-in browser lookup | **off** | Experimental Web Viewer support (desktop). Off by default: it relies on undocumented APIs — enable explicitly if you want it |
| Append date to entries | off | Adds `（YYYY-MM-DD）` to the entry headline |

Commands: *查词释义（选中文本）*, *查词释义（内置浏览器选区）*, *重建词汇索引* — hotkey-assignable.

## The bundled dictionary

Generated from [ECDICT](https://github.com/skywind3000/ECDICT) 1.0.28 (MIT) — exam word lists (中考/高考/CET4/6/考研/TOEFL/IELTS/GRE) plus BNC/COCA top-60k, Chinese gloss preferred, ~57.8k entries inlined into `main.js` as a string and parsed lazily on first lookup (startup never pays for it). Provenance, regeneration and hashing: [DICTIONARY.md](./DICTIONARY.md).

## Platform support

| Platform | Markdown lookup & collection | Web Viewer lookup |
|---|---|---|
| Windows / macOS / Linux | ✅ | ✅ (experimental) |
| iOS / Android | via command; collected notes are plain Markdown and read fine on mobile | — (Web Viewer is desktop-only) |

`minAppVersion` 1.9.0. Tested on Obsidian 1.14.x / Windows. Mobile editor integration has **not** been verified on touch devices yet.

## Known limitations

- Lookups cover **words and phrases up to 12 tokens**; no full-sentence translation.
- The Web Viewer integration uses **undocumented Obsidian internals** (Electron `<webview>` events + read-only script injection). An Obsidian update can break it; the plugin degrades gracefully and markdown lookup is unaffected. It is disclosed as experimental and disabled by default.
- Youdao's endpoint is an **unofficial public API**; if it changes, only the online fallback degrades. No sentence translations, no promises of unlimited availability.
- Cross-origin iframes, PDFs and canvas text are not captured — the panel shows "no sentence captured" and lets you paste one instead of inventing it.
- `Vault.process()` is a same-device guarantee, not a cross-device lock; simultaneous edits on two devices merge through git like any other notes.

## Privacy

- Bundled-dictionary hits never leave your machine.
- Fallback queries send **only the queried word** to `dict.youdao.com` — never your sentence, URL or notes.
- No API keys, no accounts, no telemetry. Records are plain Markdown you fully own.

## Development

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # behavior tests for pure helpers & record format
npm run build       # dist/main.js (dictionary embedded)
node scripts/deploy-local.mjs --to <vaultRoot>   # copy into a vault; keep data.json
python scripts/build-dict.py stardict.db assets/ecdict-core.json  # regenerate dictionary
```

CI runs typecheck → tests → build → manifest/versions/bundle checks on every push & PR. Releases are built by CI from a git tag (draft release with `main.js`, `manifest.json`, `styles.css`, `ecdict-core.json`). See [CONTRIBUTING.md](./CONTRIBUTING.md).

## Review notes

- Plain hand-written TypeScript bundled by esbuild; the shipped `main.js` is not minified.
- Third-party pieces: ECDICT data (MIT, notice in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)); Youdao unofficial web endpoint (adapter, optional, disclosed).
- Undocumented-API surface (Web Viewer) is isolated in `src/capture/webviewer.ts`, gated behind a setting that defaults to off.

## License

[MIT](./LICENSE) © 2026 Masino. Dictionary data © its upstream authors — see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
