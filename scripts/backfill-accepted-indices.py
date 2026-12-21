#!/usr/bin/env python3
"""Backfill question_bank.accepted_indices for rows whose correct option text repeats.

A row with two identical options scores a student wrong when he picks the twin.
The rule: accepted_indices = every index whose normalised text equals the
normalised text of the stored correct option, but only when that group has two
or more members (the column's check constraint requires length >= 2 and that the
set contains correct_index).

Run with --apply to write. Without it, it prints the plan and writes nothing.

Guard: each row is written only when id, correct_index and md5(options::text)
all still match what the plan was computed from, and accepted_indices is still
null. A row that moved is refused, not overwritten.
"""
import json, re, sys, importlib.util

DIA = re.compile(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]')
AR = "٠١٢٣٤٥٦٧٨٩"; FA = "۰۱۲۳۴۵۶۷۸۹"
SUP = {"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-","⁺":"+"}

def norm(v):
    if v is None: return ""
    t = str(v)
    t = re.sub(r'[٠-٩]', lambda d: str(AR.index(d.group())), t)
    t = re.sub(r'[۰-۹]', lambda d: str(FA.index(d.group())), t)
    t = DIA.sub("", t)
    for a, b in SUP.items(): t = t.replace(a, b)
    t = t.replace("−", "-").replace("–", "-").replace("—", "-").replace("؛", ",")
    return re.sub(r'\s+', '', t).lower()

def load():
    spec = importlib.util.spec_from_file_location("lb", "/tmp/sahahly/scripts/load-bundle.py")
    lb = importlib.util.module_from_spec(spec); spec.loader.exec_module(lb)
    return lb

def main():
    apply = "--apply" in sys.argv
    lb = load()
    rows = lb.sql("""select id::text, correct_index, accepted_indices, options, md5(options::text) as h
                     from question_bank where options is not null and format = 'mcq' order by id""")
    plan = []
    for r in rows:
        opts, stored = r['options'], r['correct_index']
        if not isinstance(opts, list) or not isinstance(stored, int) or not (0 <= stored < len(opts)):
            continue
        target = norm(opts[stored])
        if not target:
            continue
        group = sorted(i for i, o in enumerate(opts) if norm(o) == target)
        if len(group) < 2:
            continue
        if isinstance(r['accepted_indices'], list) and len(r['accepted_indices']) >= 2:
            continue
        plan.append({"id": r['id'], "stored": stored, "h": r['h'], "group": group})
    print("rows scanned:", len(rows), "| rows to write:", len(plan))
    for p in plan:
        print("  %s stored=%d accepted=%s" % (p['id'][:8], p['stored'], p['group']))
    if not apply:
        print("dry run; pass --apply to write")
        return
    if not plan:
        return
    vals = ",".join("('%s'::uuid,%d,'%s'::text,'%s'::jsonb)" % (p['id'], p['stored'], p['h'], json.dumps(p['group'])) for p in plan)
    out = lb.sql("""
      with v(id,stored,h,idxs) as (values %s)
      update question_bank q
      set accepted_indices = v.idxs, updated_at = now(), updated_by = 'backfill-accepted-indices'
      from v
      where q.id = v.id and q.correct_index = v.stored
        and md5(q.options::text) = v.h and q.accepted_indices is null
      returning q.id::text, q.correct_index, q.accepted_indices
    """ % vals)
    print("written:", len(out), "refused by guard:", len(plan) - len(out))

if __name__ == "__main__":
    main()
