#!/usr/bin/env python3
"""Release rows whose hold was conditional on a missing figure, once the figure is there.

A row is held with a reason. When the figure the reason asks for arrives, the
reason is satisfied but the row stays held, because binding a figure never
touches answer_status. Doing that by hand does not scale past a few hundred.

The rule is a whitelist, not a keyword search. A keyword search for "figure"
passed three rows whose real defect was a wrong answer, because the word
"figure" happened to appear inside a sentence about something else. So a row is
released only when the whole reason is a request for a figure:

  1. answer_status = 'held'
  2. needs_figure is false                  the serving guard is already off
  3. figures holds at least one file         the figure is actually attached
  4. the reason STARTS with "Needs ..." or "Missing ..."  it asks for an asset,
     it is not a diagnosis, a rejection, or an adjudication note
  5. the reason names a figure-type asset
  6. the reason names NO other defect       any extra clause keeps the row held

Anything unrecognised keeps the row held. The cost of holding a fixed row is
that it stays invisible; the cost of releasing a broken one is that a student
sees it. Those are not the same size.
"""
import argparse, csv, datetime, importlib.util, json, os, re

FIGURE_WORDS = re.compile(r"figure|diagram|graph|drawing|curve|photograph|table|chart|map|plot|region|section", re.I)
ASSET_REQUEST = re.compile(r"^\s*(needs|missing)\b", re.I)
SECOND_DEFECT = re.compile(
    r"option|duplicate|adjudicat|key conflict|key_conflict|reject|passage|multi-part|"
    r"answer rows|misread|truncat|draft|unverified|clean copy of the figure and|"
    r"and a clean|both correct|wrong",
    re.I,
)

def load():
    # من جوه الريبو بس — مسار /tmp المتوقع كان بيتنفذ بصلاحيات المشغّل.
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "load-bundle.py")
    if not os.path.exists(path):
        raise SystemExit("load-bundle.py not found next to this script; refusing /tmp fallback")
    spec = importlib.util.spec_from_file_location("lb", path)
    lb = importlib.util.module_from_spec(spec); spec.loader.exec_module(lb)
    return lb

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--target-status", choices=["official", "derived", "published_third_party"],
                    help="required with --apply: the reviewed status to restore (never assumed)")
    ap.add_argument("--log", default="/downloads/figure_hold_releases.csv")
    args = ap.parse_args()
    lb = load()
    rows = lb.sql("select id::text, bank_row_id, hold_reason, needs_figure, "
                  "coalesce(figures::text,'null') as figures from question_bank "
                  "where answer_status='held' order by bank_row_id")
    eligible, rejected = [], []
    for r in rows:
        reason = (r["hold_reason"] or "")
        if r["needs_figure"] is not False:                 continue
        try:
            figs = json.loads(r["figures"] or "null")
        except ValueError:
            continue
        if not (isinstance(figs, list) and any(
                isinstance(f, dict) and str(f.get("path") or "").strip() for f in figs)):
            continue
        if not ASSET_REQUEST.match(reason):                continue
        if not FIGURE_WORDS.search(reason):                continue
        if SECOND_DEFECT.search(reason):
            rejected.append((r, "reason names a second defect")); continue
        eligible.append(r)
    print("held rows scanned:", len(rows))
    print("eligible to release:", len(eligible))
    print("kept because the reason names more than a figure:", len(rejected))
    for r in eligible:
        print("  release", r["bank_row_id"], "-", (r["hold_reason"] or "")[:80])
    for r, why in rejected[:8]:
        print("  keep   ", r["bank_row_id"], "-", (r["hold_reason"] or "")[:70])
    if args.apply and not args.target_status:
        raise SystemExit("--apply requires --target-status (reviewed status; not assumed)")
    if not args.apply:
        print("dry run - nothing written")
        return
    if not eligible:
        print("nothing to release"); return
    note = ("Released automatically: the hold asked only for a figure, the figure is attached, "
            "and the reason names no second defect.")
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    fresh = not os.path.exists(args.log) or os.path.getsize(args.log) == 0
    out = []
    for r in eligible:
        # CAS على نص سبب الحجز الممسوح بالحرف: لو السبب اتغيّر بعد المسح
        # الصف يفضل محجوزًا. والحالة المستعادة اختيار مراجع صريح، مش افتراض.
        out += lb.sql("""update question_bank set answer_status=%s, hold_reason=null,
                    answer_note=%s, updated_at=now(), updated_by='figure-release'
                    where id='%s'::uuid and answer_status='held'
                      and hold_reason=%s
                      and needs_figure is false and figures is not null
                      and figures::text <> '[]'
                    returning bank_row_id""" % (
            lb.esc(args.target_status), lb.esc(note), r["id"], lb.esc(r["hold_reason"] or "")))
    with open(args.log, "a", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        if fresh: writer.writerow(["released_at", "bank_row_id", "old_reason"])
        for r in out: writer.writerow([stamp, r["bank_row_id"], ""])
    print("released:", len(out), "of", len(eligible), "| log:", args.log)

if __name__ == "__main__":
    main()
