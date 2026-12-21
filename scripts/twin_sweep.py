#!/usr/bin/env python3
"""Join held rows to their twins across the ministry 2023 papers.

The paper map (moe_paper_map_*.csv) says which papers are the same exam printed
in different languages: eight exams, three printings each, 24 papers. The join is
exam_id + question number, and question number comes from paper_ref ('p19/model1/q25')
or from bank_row_id when paper_ref is null.

The point of the join is not to hold everything a held row touches. A hold is
either a property of the question or a property of one printing's crop, and the
two need opposite actions:

  figure hold, live twin has its own figure   -> the live row is fine
  figure hold, live twin has no figure either -> the live row is defective: hold it
  content hold, stems carry the same numbers  -> shared defect: hold the live row
  content hold, stems differ                  -> printing-specific: read the page

Run with --apply to hold the rows the third and second rules prove defective.
Every write is guarded on the row still being live and still lacking a figure.
"""
import argparse, csv, importlib.util, re, sys
from collections import defaultdict

FIG = re.compile(r'figure|graph|diagram|table|photograph|صورة|شكل|جدول|رسم', re.I)

def load():
    spec = importlib.util.spec_from_file_location("lb", "/tmp/sahahly/scripts/load-bundle.py")
    lb = importlib.util.module_from_spec(spec); spec.loader.exec_module(lb)
    return lb

def qnum(row):
    for text in (row['paper_ref'], row['bank_row_id']):
        m = re.search(r'q([0-9]+)$', text or '')
        if m:
            return int(m.group(1))
    return None

def digits(text):
    return sorted(re.findall(r'[0-9]+', text or ''))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--map", required=True)
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    lb = load()
    rows = list(csv.DictReader(open(args.map)))
    exam_of = {r['paper_id']: r['exam_id'] for r in rows}
    twinned = {r['paper_id'] for r in rows if r['twin_papers'] and r['twin_papers'] != 'none'}
    db = lb.sql("""select id::text, bank_row_id, language, answer_status, hold_reason, paper_ref,
                     substring(source_url from 'examq2023/([0-9]+)\\.pdf') as paper,
                     (figures is not null and figures::text not in ('null','[]')) as has_fig,
                     needs_figure, left(question, 300) as q
                   from question_bank where source_url like '%examq2023%'""")
    groups = defaultdict(list)
    unnumbered = 0
    for r in db:
        if r['paper'] not in twinned:
            continue
        n = qnum(r)
        if n is None:
            unnumbered += 1
            continue
        groups[(exam_of[r['paper']], n)].append(r)
    print("ministry rows:", len(db), "| twinned papers:", len(twinned))
    print("groups:", len(groups), "| sizes:", sorted({len(v) for v in groups.values()}), "| rows with no question number:", unnumbered)
    mixed = [(k, v) for k, v in groups.items() if any(x['answer_status'] == 'held' for x in v)
             and any(x['answer_status'] != 'held' for x in v)]
    print("fully held:", sum(1 for v in groups.values() if all(x['answer_status'] == 'held' for x in v)),
          "| fully live:", sum(1 for v in groups.values() if all(x['answer_status'] != 'held' for x in v)),
          "| mixed:", len(mixed))
    buckets = defaultdict(list)
    for k, v in mixed:
        held = [x for x in v if x['answer_status'] == 'held']
        figure_hold = all(FIG.search(x['hold_reason'] or '') for x in held)
        for live in (x for x in v if x['answer_status'] != 'held'):
            if figure_hold and live['has_fig']:
                buckets['fine: hold is a crop, live twin has its own figure'].append((k, live))
            elif figure_hold:
                buckets['DEFECT: needs a figure, has none'].append((k, live))
            elif all(digits(live['q']) == digits(h['q']) for h in held):
                buckets['DEFECT: same numbers, shared defect'].append((k, live))
            else:
                buckets['read the page: stems differ'].append((k, live))
    for name, items in sorted(buckets.items()):
        print("\n%-52s %d" % (name, len(items)))
        for k, live in items:
            print("   %-9s q%-3s paper %s/%s fig=%s" % (k[0].split('-')[-1], k[1], live['paper'], live['language'], live['has_fig']))
    targets = [live for name in ('DEFECT: needs a figure, has none', 'DEFECT: same numbers, shared defect')
               for _k, live in buckets[name] if not live['has_fig']]
    if not targets:
        print("\nnothing proven defective; nothing to write")
        return
    if not args.apply:
        print("\n%d rows proven defective; dry run, nothing written" % len(targets))
        return
    reason = ("Held on twin evidence from the ministry 2023 paper map: the same question in the other printings "
              "is held, and this row carries the same defect (needs a figure and has none).")
    ids = ",".join(lb.esc(t['id']) + "::uuid" for t in targets)
    out = lb.sql("""update question_bank set answer_status='held', hold_reason=%s,
                    updated_at=now(), updated_by='twin-sweep'
                    where id in (%s) and answer_status <> 'held' and figures is null
                    returning bank_row_id""" % (lb.esc(reason), ids))
    print("\nheld:", len(out), "of", len(targets), "| refused by guard:", len(targets) - len(out))

if __name__ == "__main__":
    main()
