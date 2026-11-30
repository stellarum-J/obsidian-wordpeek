# Dictionary provenance

The bundled offline dictionary is a deterministic subset of ECDICT, regenerated with `scripts/build-dict.py`.

| Item | Value |
|---|---|
| Upstream | [ECDICT](https://github.com/skywind3000/ECDICT) release **1.0.28** (MIT, © 2017 Linwei) |
| Input | `ecdict-sqlite-28.zip` → `stardict.db` (851,288,064 bytes, the full table) |
| Script | `scripts/build-dict.py` |
| Tier A | every entry tagged `zk` / `gk` / `cet4` / `cet6` / `ky` / `toefl` / `ielts` / `gre` — 14,942 entries |
| Tier B | entries with BNC/COCA frequency rank ≤ 60,000, added by rank until the JSON reaches 24 MB — 42,899 entries |
| Fields kept | Chinese gloss (`translation`, falling back to `definition`) and phonetic. The `exchange` (word-form) column is **not** retained; base forms are guessed by rules at lookup time |
| Asset | `assets/ecdict-core.json` — 57,841 entries, 4,135,510 bytes |

## Hashes

Measured on 2026-11-30. The asset in this repository was regenerated from a fresh download of the upstream release with the script above and is byte-identical to the committed file.

| File | SHA-256 |
|---|---|
| `stardict.db` (input) | `2b5b40c2bdba04da0a51c8672e090f166987d5d895f32eb3fbfc5a516455fc75` |
| `ecdict-core.json` (output) | `eccf59acfc83c2c12dc984998b09c589b7a41d917f7678fa4a6ba7d30444afbf` |

## Reproduce

```bash
# 1. download and unzip https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip
python scripts/build-dict.py stardict.db assets/ecdict-core.json
# the script prints both hashes; they must match the table above
npm run build   # re-embeds the asset into dist/main.js
```

When you regenerate after an upstream update, replace the table above with the values the script prints — never copy a hash from somewhere else.

## Licensing

ECDICT is distributed under the MIT License; the full notice is reproduced in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) and in the header of the built `main.js`, so it travels with every installed copy.
