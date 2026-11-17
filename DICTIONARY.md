# Dictionary provenance

The bundled offline dictionary is a deterministic subset of ECDICT — regenerated any time with `scripts/build-dict.py`.

| Item | Value |
|---|---|
| Upstream | [ECDICT](https://github.com/skywind3000/ECDICT) release **1.0.28** (MIT, © 2017 Linwei) |
| Input | `ecdict-sqlite-28.zip` → `stardict.db` (~850 MB, full table) |
| Script | `scripts/build-dict.py` |
| Rules | Tier A: entries tagged zk / gk / cet4 / cet6 / ky / toefl / ielts / gre (all kept); Tier B: BNC/COCA frequency rank ≤ 60000, added by rank until the 24 MB JSON budget |
| Fields | Chinese gloss (`translation`, fallback `definition`), phonetic; lemma/exchange columns not retained |
| Current asset | `assets/ecdict-core.json` — 57,841 entries, ~4.0 MB (generated 2026-11 from 1.0.28) |

## Hashes

The generation script prints SHA-256 of both input and output; record them here on each regeneration.

- `sha256(stardict.db)`: *to be recorded at next regeneration* — the 1.2.0 asset predates hash recording; do not fabricate.
- `sha256(ecdict-core.json)`: *to be recorded at next regeneration*.

## Reproduce

```bash
# 1. download & unzip https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip
python scripts/build-dict.py stardict.db assets/ecdict-core.json
npm run build   # re-embeds the asset into dist/main.js
```
