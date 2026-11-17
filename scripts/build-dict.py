#!/usr/bin/env python3
"""Generate the bundled offline dictionary (assets/ecdict-core.json) from ECDICT's SQLite release.

Usage:
    python scripts/build-dict.py <path/to/stardict.db> <path/to/ecdict-core.json>

Getting stardict.db:
    1. Download https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip
    2. Unzip it; the archive contains stardict.db (~850 MB, the full 3.4M-entry table)

Filtering rules (identical to the dictionary bundled with WordPeek 1.2.0):
    - Tier A: every entry tagged for an exam list (zk/gk/cet4/cet6/ky/toefl/ielts/gre)
    - Tier B: entries with BNC/COCA frequency rank <= 60000, added by rank
      until the JSON output reaches the byte budget
    - Chinese gloss (translation column) preferred over the WordNet English definition

The script prints SHA-256 hashes of the input database and the output JSON —
record them in DICTIONARY.md when you regenerate the asset.
"""

import hashlib
import json
import sqlite3
import sys

EXAM_TAGS = {"zk", "gk", "cet4", "cet6", "ky", "toefl", "ielts", "gre"}
RANK_MAX = 60000
BUDGET_BYTES = 24 * 1024 * 1024


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build(db_path: str, out_path: str) -> None:
    con = sqlite3.connect(db_path)
    tier_a, tier_b, seen = {}, [], set()
    for word, ph, cn, en, tag, bnc, frq in con.execute(
        "select word, phonetic, translation, definition, tag, bnc, frq from stardict"
    ):
        w = (word or "").strip()
        de = (cn or "").strip() or (en or "").strip()
        if not w or not de:
            continue
        wl = w.lower()
        if wl in seen:
            continue
        ranks = [r for r in (bnc if bnc and bnc > 0 else None,
                             frq if frq and frq > 0 else None) if r is not None]
        rank = min(ranks) if ranks else 10**9
        gloss = "；".join(x.strip() for x in de.replace("\r", "").split("\n") if x.strip())[:260]
        phon = (ph or "").strip()[:60]
        if set((tag or "").split()) & EXAM_TAGS:
            tier_a[wl] = [phon, gloss]
            seen.add(wl)
        elif rank <= RANK_MAX:
            tier_b.append((rank, wl, phon, gloss))
            seen.add(wl)

    tier_b.sort(key=lambda x: x[0])
    final = dict(tier_a)
    size = len(json.dumps(final, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    kept_b = 0
    for _rank, wl, phon, gloss in tier_b:
        if wl in final:
            continue
        add = len(json.dumps([phon, gloss], ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + len(wl) + 5
        if size + add > BUDGET_BYTES:
            break
        final[wl] = [phon, gloss]
        size += add
        kept_b += 1

    with open(out_path, "w", encoding="utf-8") as f:
        f.write(json.dumps(final, ensure_ascii=False, separators=(",", ":")))
    print(f"entries: {len(final)} ({len(tier_a)} exam + {kept_b} frequency), "
          f"{size / 1024 / 1024:.1f} MB -> {out_path}")
    print(f"sha256(stardict.db)     = {sha256(db_path)}")
    print(f"sha256(ecdict-core.json)= {sha256(out_path)}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    build(sys.argv[1], sys.argv[2])
