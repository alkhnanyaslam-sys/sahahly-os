#!/usr/bin/env python3
"""Assert that every row a load file delivered actually landed in question_bank.

The failure this exists for, found 2026-12-20: the bank's uniqueness is on
question_hash, and question_hash was computed from the question stem alone. A
book that repeats a stem ("أي العبارات الآتية صحيحة؟") delivered 109 rows and
landed 108; the insert was rejected and nothing in the load report noticed,
because the report counted rows delivered, not rows present afterwards.

The second failure this exists for, found later the same night: an insert that
reported success and changed nothing. The statement carried
`on conflict do nothing`, the unique index on question_hash swallowed eight
rows, no error was raised, and the load "succeeded" while the bank did not
move. So a load's result is the number of rows the statement affected, never
its exit status, and a load whose affected count differs from the rows it
delivered is a failure that names the rows.

Usage:
  python3 scripts/load-assert.py --file /downloads/part-l2.jsonl
  python3 scripts/load-assert.py --file a.jsonl --file b.jsonl --expect 109
  python3 scripts/load-assert.py --file a.jsonl --affected /tmp/returned.json

Exit codes: 0 every delivered id is in the bank; 2 ids are missing; 3 the file
itself carries a hash collision (two rows that would fight over one hash);
6 the insert's affected ids do not match the delivered ids.
"""
import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request


LETTERS = ["أ", "ب", "ج", "د"]


def env_value(key):
    for path in ("/tmp/sahahly/.env.local", os.path.join(os.getcwd(), ".env.local")):
        if not os.path.exists(path):
            continue
        for line in open(path):
            line = line.strip()
            if line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k == key:
                return v.strip().strip('"').strip("'")
    return os.environ.get(key)


def query(sql):
    pat = open("/home/sandbox/.vault/supabase-pat-for-nazemly-os-database-migration-ef83c7/password").read().strip()
    req = urllib.request.Request(
        "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": "Bearer " + pat, "Content-Type": "application/json"},
    )
    return json.load(urllib.request.urlopen(req))


def hash_of(row):
    """The loader's hash formula: the question, or the question and its options.

    Stem alone is what the app uses for questions a teacher types in. A load
    file must use stem + options whenever the stem is not unique, and say so on
    the row; this function reproduces the file's own value when it carries one.
    """
    if row.get("question_hash"):
        return row["question_hash"]
    stem = (row.get("question") or row.get("stem") or row.get("stem_ar")
            or row.get("question_ar") or "").strip()
    opts = row.get("options") or row.get("options_ar") or row.get("options_printed")
    if isinstance(opts, dict):
        opts = [opts[k] for k in ("أ", "ب", "ج", "د") if k in opts]
    if isinstance(opts, list) and opts:
        return hashlib.sha256((stem + "\n" + "\n".join(str(o) for o in opts)).encode()).hexdigest()
    return hashlib.sha256(stem.encode()).hexdigest()


def answer_of(row):
    """The row's own answer, as the bank stores it: a text, or answers on its parts.

    The failure this exists for, made twice on 2026-12-21 by the same hand: an
    insert that carried the key letter and the correct index but not the answer
    text. The row landed, looked complete in a table view, and was invisible to
    every serving predicate - the paper route needs model_answer or parts, so a
    row with a letter and no answer never prints and nothing reports it. The
    first was p19:q11, the second was the ten re-opened ministry absences.
    """
    for key in ("model_answer", "answer", "answer_text", "answer_ar", "model_answer_ar"):
        value = row.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    parts = row.get("parts")
    if isinstance(parts, list) and parts:
        answers = []
        for part in parts:
            if isinstance(part, dict):
                answers.append(str(part.get("answer") or "").strip())
            else:
                answers.append(str(part or "").strip())
        if answers and all(answers):
            return " + ".join(answers)
    return None


def answered_option(row):
    """The option the row's own answer points at, or None.

    The answer is carried three ways in these files: an index (0- or 1-based), a
    letter label, or a printed answer cell. This resolves whichever is present to
    the option text, so the answer text can be compared with the option it names.
    """
    options = row.get("options") or row.get("options_ar") or row.get("options_printed")
    if isinstance(options, str):
        options = [x for x in options.split("|") if x.strip()]
    if isinstance(options, dict):
        options = [options[k] for k in ("أ", "ب", "ج", "د") if k in options]
    if not isinstance(options, list) or not options:
        return None
    base = row.get("index_base")
    if isinstance(base, str):
        base = 1 if base.strip().startswith("1") else 0
    base = 0 if base is None else int(base)
    for key in ("answer_index", "answer_opt_index", "correct_index"):
        value = row.get(key)
        if value is None:
            continue
        try:
            i = int(value) - base
        except (TypeError, ValueError):
            continue
        if 0 <= i < len(options):
            return str(options[i])
    for key in ("answer_label", "key_letter", "printed_answer_label"):
        label = row.get(key)
        if isinstance(label, str) and label.strip() in LETTERS:
            i = LETTERS.index(label.strip())
            if i < len(options):
                return str(options[i])
    return None


def compare_affected(delivered_ids, affected_ids):
    """Rows delivered but not affected, and rows affected but never delivered.

    `affected_ids` is what the insert's RETURNING clause handed back, not a
    count: a count tells you the size of the hole, the ids tell you where it is.
    """
    delivered = set(delivered_ids)
    affected = set(affected_ids)
    return sorted(delivered - affected), sorted(affected - delivered)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", action="append", required=True)
    ap.add_argument("--expect", type=int, default=None, help="rows the file is expected to deliver")
    ap.add_argument("--index-base", type=int, choices=(0, 1), default=None,
                    help="0 or 1: the base of every *_index field in this file. Required unless each row carries index_base.")
    ap.add_argument("--affected", default=None,
                    help="JSON file holding the bank_row_ids the insert's RETURNING clause produced;"
                         " compared against the delivered ids")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    delivered = {}
    collisions = {}
    label_bad = []
    no_answer = []
    answer_drift = []
    base_seen = set()
    for path in args.file:
        for line in open(path):
            line = line.strip()
            if not line:
                continue
            row = json.loads(line)
            rid = row.get("bank_row_id")
            if not rid:
                continue
            delivered[rid] = path
            if answer_of(row) is None:
                no_answer.append(rid)
            option = answered_option(row)
            answer = answer_of(row)
            if option is not None and answer:
                a = option.strip().lower()
                b = answer.strip().lower()
                if a not in b and b not in a:
                    answer_drift.append((rid, option, answer))
            base = args.index_base
            if base is None:
                for key in ("index_base", "answer_index_base", "printed_index_base"):
                    if row.get(key) is not None:
                        base = row.get(key)
                        break
            if isinstance(base, str):
                base = 1 if base.strip().startswith("1") else 0
            if base is None:
                print("REFUSED: %s has no index base. Every load file declares \"index_base\": 0 or 1"
                      " (or pass --index-base), because two files with two bases both look plausible and"
                      " both fail silently: the chemistry tranche 22 file was 0-based and the ministry file"
                      " is 1-based, and reading one as the other writes every answer one option short."
                      % path)
                return 4
            base = int(base)
            base_seen.add(base)
            for lf, xf in (("answer_label", "answer_index"), ("key_letter", "answer_opt_index"),
                           ("printed_answer_label", "printed_answer_index")):
                lab, idx = row.get(lf), row.get(xf)
                if lab is None or idx is None:
                    continue
                if lab in LETTERS and int(idx) - base != LETTERS.index(lab):
                    label_bad.append((rid, lf, lab, xf, idx, base))
            h = hash_of(row)
            collisions.setdefault(h, []).append(rid)

    if label_bad:
        print("LABEL DISAGREES WITH INDEX under the declared base - these rows would print the wrong option:")
        for rid, lf, lab, xf, idx, base in label_bad[:20]:
            print("  %s  %s=%s but %s=%s at index_base %d" % (rid, lf, lab, xf, idx, base))
        print("Nothing written. Fix the file or its index_base.")
        return 5
    if answer_drift:
        # A list, not a rewrite. The same answer is often written in two registers -
        # a short label in the option and a full description in the answer text - and
        # demanding equality would break rows like biology's q59, where the option is a
        # bare marker and the answer text carries the meaning. The output is the list;
        # a person reads it. docs/answer-comparison-rules.md has the three rules.
        print("ANSWER TEXT AND THE OPTION IT POINTS AT DO NOT CONTAIN ONE ANOTHER (%d):"
              % len(answer_drift))
        for rid, option, answer in answer_drift[:40]:
            print("  %s\n      option: %s\n      answer: %s" % (rid, option[:90], answer[:90]))
        print("Not a refusal: this is the list to read, not a rewrite to run.")

    if no_answer:
        print("ROWS WITH NO ANSWER - these would land complete-looking and never print:")
        for rid in no_answer[:40]:
            print("  %s   %s" % (rid, delivered[rid]))
        print("The paper route needs model_answer or parts; a row with a key letter and no answer"
              " passes every other check and serves nothing. Nothing written.")
        return 7
    if len(base_seen) > 1:
        print("REFUSED: the file mixes index bases %s." % sorted(base_seen))
        return 4

    dups = {h: ids for h, ids in collisions.items() if len(ids) > 1}
    if dups:
        print("HASH COLLISION inside the file - these rows would fight over one question_hash:")
        for h, ids in dups.items():
            print("  %s  %s" % (h[:16], ", ".join(ids)))
        print("Fix the file's hash formula (stem + options) before loading. Nothing written.")
        return 3

    ids = sorted(delivered)
    landed = set()
    for i in range(0, len(ids), 200):
        chunk = ids[i:i + 200]
        inlist = ",".join("'%s'" % x.replace("'", "''") for x in chunk)
        for r in query("select bank_row_id from question_bank where bank_row_id in (%s)" % inlist):
            landed.add(r["bank_row_id"])

    # The check that would have caught the two inserts that landed a key letter with no answer text:
    # the file carried an answer, the row did not. A row in the bank with neither model_answer nor
    # parts is invisible to the paper route and to every counter, so the load is not done until the
    # landed rows carry what the file said they carried.
    empty = []
    for i in range(0, len(ids), 200):
        chunk = ids[i:i + 200]
        inlist = ",".join("'%s'" % x.replace("'", "''") for x in chunk)
        for r in query("select bank_row_id from question_bank where bank_row_id in (%s)"
                       " and model_answer is null and parts is null" % inlist):
            empty.append(r["bank_row_id"])
    if empty:
        print("LANDED WITH NO ANSWER IN THE BANK - the row exists and cannot print:")
        for rid in empty[:40]:
            print("  %s   %s" % (rid, delivered.get(rid, "(not from this file)")))
        print("The file declared an answer for these rows and the bank has none. That is an insert"
              " missing a column, not a bad file - the row is invisible to the paper route and to"
              " every counter while looking complete in a table view.")
        return 7

    if args.affected:
        with open(args.affected, encoding="utf-8") as handle:
            payload = json.load(handle)
        affected = [x["bank_row_id"] if isinstance(x, dict) else x for x in payload]
        swallowed, invented = compare_affected(ids, affected)
        if swallowed or invented:
            print("AFFECTED COUNT DOES NOT MATCH THE FILE - the insert reported success and moved %d of %d rows."
                  % (len(affected), len(ids)))
            for x in swallowed[:40]:
                print("  delivered, not affected: %s   %s" % (x, delivered[x]))
            for x in invented[:40]:
                print("  affected, never delivered: %s" % x)
            print("Nothing is trusted from this load until the gap is named. The usual cause is"
                  " `on conflict do nothing` meeting the unique index on question_hash.")
            return 6

    missing = [x for x in ids if x not in landed]
    if not args.quiet:
        print("delivered %d, landed %d, missing %d" % (len(ids), len(landed), len(missing)))
        if args.expect is not None and args.expect != len(ids):
            print("WARNING: file holds %d rows, --expect said %d" % (len(ids), args.expect))
    if missing:
        print("MISSING from question_bank (delivered, not landed):")
        for x in missing:
            print("  %s   %s" % (x, delivered[x]))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
