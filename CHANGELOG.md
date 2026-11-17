# Changelog

## 1.2.0 (unreleased → tag `1.2.0`)

Context collection release — collected records now preserve *where you met the word*.

- **Added**: per-source collection notes — 收录原句 freezes the selected word, its original sentence, page title & URL, dictionary source, sense-confirmation status, capture time and a stable block id (`^wp-xxxxxxxx`) into one Markdown file per source article.
- **Added**: rebuildable 词汇索引 (word → record block links) via the *重建词汇索引* command; record files remain the single source of truth.
- **Added**: occurrence-level deduplication — identical (source, sentence, selection) saves once; the same word in another sentence is a new record.
- **Added**: editable sentence snapshot in the lookup panel; failed extraction is shown honestly (“未取得原句”) with a manual paste option — never fabricated.
- **Added**: sense confirmation — click a definition to mark it as the contextual sense; otherwise records store 「词典释义，语境义未确认」.
- **Added**: save → undo (only removes the untouched block this save created) and 打开记录 (opens the record at its block).
- **Changed**: bundled ECDICT dictionary inlined into `main.js` (lazy-parsed, 4 MB), no extra asset to install.
- **Changed**: Web Viewer integration rebuilt — read-only selection probe + host-side context menu (Electron `context-menu` event), no page-writable action channel, no `userGesture`; re-injected per navigation; cleaned up on unload. Default off in public builds.
- **Changed**: minAppVersion 1.4.0 → 1.9.0 (Web Viewer era; older versions untested).
- **Internal**: TypeScript + esbuild rewrite (source of the 1.1.x single-file plugin), behavior tests, CI & release pipeline.
- **Fixed** (code review round): the Web Viewer setting now actually attaches/detaches capture at runtime; sentence location uses the full selection and reports “未取得原句” instead of guessing on ambiguous matches; the web context is frozen at right-click (menu clicks no longer re-read the page); command lookups address only the frontmost Web Viewer tab; failed saves are retryable; undo no longer reports success when nothing was removed; a page title change no longer splits records across files (file identity = URL/path hash); the embedded dictionary's license notice ships inside `main.js`.

## 1.1.2

- Lookup modal: plain 关闭 / 收录 buttons.

## 1.1.1

- Single right-click item; fixed checkbox rendering (`createEl` ignores `type`).

## 1.1.0

- Bundled offline ECDICT dictionary with lemmatization; session-cached online fallback; data source shown in the panel.

## 1.0.0

- First version: right-click lookup in editor/reading view, experimental Web Viewer support, markdown vocabulary collection (simple list append).
