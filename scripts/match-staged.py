#!/usr/bin/env python3
"""Match staged questions against the bank on content, not on text alone.

Identity rule (docs/load-invariants.md s8): a question is the same question when
its stem AND all of its options agree. A stem-only match fails on text errors and
the failure looks like a new question, so a near match is computed as well and
reported as "same question, typo" instead of "new".

Usage:
  python3 scripts/match-staged.py --staged FILE.jsonl [--bank FILE.json] [--json OUT]

The bank file is a JSON array of rows with bank_row_id, question, options,
correct_index, answer_status. Pull it with scripts/pull-bank.py.
"""
import argparse
import json
import re
import sys
import unicodedata
from collections import defaultdict

ARABIC_DIACRITICS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
AR_DIGITS = {ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}
AR_DIGITS.update({ord(c): str(i) for i, c in enumerate("۰۱۲۳۴۵۶۷۸۹")})

LETTERS = ["أ", "ب", "ج", "د"]


def norm(s):
    """Normalise Arabic text so that spelling variants of the same word collapse."""
    if s is None:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = s.translate(AR_DIGITS)
    s = ARABIC_DIACRITICS.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ٱ", "ا")
    s = s.replace("ى", "ي").replace("ئ", "ي").replace("ؤ", "و")
    s = s.replace("ة", "ه")
    s = s.replace("ـ", "")
    # drop the leading question number the PDF extraction leaves in the stem
    s = re.sub(r"^\s*[.،]?\s*\d+\s*", "", s)
    s = re.sub(r"\(\s*\d+\s*درجه\s*\)", " ", s)
    s = re.sub(r"[^\w\u0600-\u06FF]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def opt_list(options):
    """Options as a letter -> text mapping, tolerant of dict or list shapes."""
    if not options:
        return {}
    if isinstance(options, dict):
        return {k: v for k, v in options.items()}
    return {LETTERS[i]: v for i, v in enumerate(options) if i < 4}


def stem_of(r):
    """The stem field differs by producer: question, question_text, or stem."""
    for field in ("question_text", "question", "stem"):
        value = r.get(field)
        if isinstance(value, str) and value.strip():
            return value
    return ""


def key_of(stem, options):
    o = opt_list(options)
    return norm(stem) + " || " + " | ".join(norm(o.get(l, "")) for l in LETTERS)


def lev(a, b):
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--staged", required=True)
    ap.add_argument("--bank", default="/tmp/bank_all.json")
    ap.add_argument("--json", default="/tmp/match-result.json")
    ap.add_argument("--max-dist", type=int, default=None,
                    help="max edit distance on the stem to call it the same question with a typo "
                         "(default 3; 0 when every staged row carries a bank_row_id)")
    ap.add_argument("--require-ids", action="store_true",
                    help="refuse the file unless every row carries a bank_row_id")
    args = ap.parse_args()

    staged = [json.loads(l) for l in open(args.staged, encoding="utf-8") if l.strip()]
    bank = json.load(open(args.bank, encoding="utf-8"))

    # A ministry printing exists in several languages, and the same item number on
    # the same printed page can be two distinct rows that differ only in a label
    # (w against P). Identity is the row, never the number, so a ministry file must
    # name its rows: a file that falls back to stem distance can read the French
    # item as the English one and skip it. See docs/load-invariants.md,
    # "a printing is part of a row's identity".
    missing = [r for r in staged if not r.get("bank_row_id")]
    ministry = args.require_ids or any(
        str(r.get("bank_row_id") or "").startswith("moe-")
        or "وزارة التربية" in str(r.get("source_book") or "")
        for r in staged
    )
    if ministry and missing:
        sys.exit(
            "refused: %d of %d rows carry no bank_row_id, and this file is a ministry "
            "printing where a label-only difference makes two rows. Add the id to every "
            "row, or pass --max-dist explicitly if the file is not a printing."
            % (len(missing), len(staged))
        )

    # When every row names itself, distance is never used: say so with 0 rather than
    # leaving a fuzzy default that could only ever do harm here.
    if args.max_dist is None:
        args.max_dist = 0 if not missing else 3

    # dedupe staged on content key
    seen = {}
    dupes = 0
    uniq = []
    for r in staged:
        # A file that carries its own unique id is deduped on that id: two
        # questions can share a stem and four identical option texts (diagram
        # options especially), and collapsing them on content would drop a
        # real question from the load.
        rid = r.get("bank_row_id")
        k = rid if rid else key_of(stem_of(r), r.get("options"))
        if k in seen:
            dupes += 1
            seen[k]["_copies"] += 1
            continue
        r["_copies"] = 1
        seen[k] = r
        uniq.append(r)

    bank_by_key = {}
    for b in bank:
        bank_by_key.setdefault(key_of(b.get("question"), b.get("options")), []).append(b)

    # inverted index for near matching
    df = defaultdict(int)
    post = defaultdict(list)
    bstem = []
    for i, b in enumerate(bank):
        t = set(norm(b.get("question")).split())
        bstem.append(t)
        for w in t:
            df[w] += 1
            post[w].append(i)

    result = []
    for r in uniq:
        stem = stem_of(r)
        k = key_of(stem, r.get("options"))
        rec = {
            "source_file": r.get("source_file"),
            "page": r.get("page"),
            "q_no": r.get("q_no"),
            "copies": r.get("_copies"),
            "stem": stem,
            "answer_letter": r.get("answer_letter"),
            "options": opt_list(r.get("options")),
            "verdict": None,
            "match": None,
            "distance": None,
        }
        if k in bank_by_key:
            m = bank_by_key[k][0]
            rec["verdict"] = "same_question"
            rec["match"] = m.get("bank_row_id")
            rec["match_status"] = m.get("answer_status")
            result.append(rec)
            continue
        # near match: block on rare tokens shared with a bank row
        toks = sorted(set(norm(stem).split()), key=lambda w: df.get(w, 0))[:6]
        cand = defaultdict(int)
        for w in toks:
            for i in post.get(w, []):
                cand[i] += 1
        best = None
        ns = norm(stem)
        for i, shared in cand.items():
            if shared < max(2, len(toks) - 2):
                continue
            d = lev(ns, norm(bank[i].get("question")))
            if best is None or d < best[0]:
                best = (d, i)
        if best and best[0] <= args.max_dist:
            m = bank[best[1]]
            rec["verdict"] = "same_question_typo"
            rec["distance"] = best[0]
            rec["match"] = m.get("bank_row_id")
            rec["match_status"] = m.get("answer_status")
        else:
            rec["verdict"] = "new"
            if best:
                rec["distance"] = best[0]
                rec["nearest"] = bank[best[1]].get("bank_row_id")
        result.append(rec)

    json.dump(result, open(args.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    counts = defaultdict(int)
    for r in result:
        counts[r["verdict"]] += 1
    print(f"staged rows: {len(staged)}  distinct: {len(uniq)}  duplicate copies dropped: {dupes}")
    for k, v in sorted(counts.items()):
        print(f"  {k}: {v}")
    for r in result:
        if r["verdict"] != "new":
            print(f"  {r['verdict']:20s} d={r['distance']} p{r['page']} q{r['q_no']} -> {r['match']} [{r['match_status']}] :: {r['stem'][:70]}")
    print(f"\nwritten {args.json}")


if __name__ == "__main__":
    main()
