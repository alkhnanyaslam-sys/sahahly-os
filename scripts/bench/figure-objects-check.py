#!/usr/bin/env python3
"""كل مسار شكل في question_bank لازم يقابله كائن في الـbucket.

الفحص ده كان هيمسك ٣٢ صف راقي 2021-1 اللي اتحطّ لهم مسار ومحدش رفع الصور،
واتمسك بدل منه بالعين بعد ساعتين. مش بيكلّف أي نداء موديل، وبيطبع الصفوف
اللي مسارها مش موجود مقسومة على الورقة.

الاستخدام:
    python3 scripts/bench/figure-objects-check.py
    python3 scripts/bench/figure-objects-check.py --json
"""
import json, os, sys, urllib.request, collections

PAT = open(os.environ.get('SUPABASE_PAT_FILE', '/home/sandbox/.vault/supabase-pat-for-nazemly-os-database-migration-ef83c7/password')).read().strip()
PROJECT = 'txendrbonbhrmakopbfc'
API = 'https://api.supabase.com/v1/projects/%s/database/query' % PROJECT
SB = 'https://%s.supabase.co' % PROJECT
BUCKET = 'question-figures'

def sql(q):
    r = urllib.request.Request(API, data=json.dumps({'query': q}).encode(),
        headers={'Authorization': 'Bearer ' + PAT, 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(r, timeout=120))

def service_key():
    path = os.environ.get('ENV_LOCAL', '/tmp/sahahly/.env.local')
    for line in open(path):
        if line.startswith('SUPABASE_SERVICE_ROLE_KEY='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('SUPABASE_SERVICE_ROLE_KEY not found in %s' % path)

def list_objects(prefix, key):
    out, offset = set(), 0
    while True:
        body = json.dumps({'prefix': prefix, 'limit': 1000, 'offset': offset,
                           'sortBy': {'column': 'name', 'order': 'asc'}}).encode()
        req = urllib.request.Request(SB + '/storage/v1/object/list/' + BUCKET, data=body,
            headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
        items = json.load(urllib.request.urlopen(req, timeout=60))
        if not items:
            break
        for it in items:
            if it.get('id') is None:
                continue
            out.add((prefix + it['name']) if prefix.endswith('/') else (prefix + it['name']))
        offset += 1000
        if len(items) < 1000:
            break
    return out

def main():
    key = service_key()
    rows = []
    offset = 0
    while True:
        page = sql("select id, paper_ref, figures::text f from question_bank "
                   "where jsonb_array_length(coalesce(figures,'[]'::jsonb)) > 0 "
                   "order by id limit 1000 offset %d" % offset)
        if not page:
            break
        rows += page
        offset += 1000
        if len(page) < 1000:
            break

    paths = collections.Counter()
    row_paths = {}
    for r in rows:
        got = []
        for e in json.loads(r['f']):
            p = e.get('path') or e.get('file')
            if p:
                paths[p] += 1
                got.append(p)
        row_paths[r['id']] = got

    prefixes = sorted({p.split('/')[0] + '/' for p in paths if '/' in p})
    existing = list_objects('', key)
    for pref in prefixes:
        existing |= list_objects(pref, key)

    missing = sorted(p for p in paths if p not in existing)
    bad_rows = {rid: [p for p in ps if p in missing] for rid, ps in row_paths.items()}
    bad_rows = {rid: ps for rid, ps in bad_rows.items() if ps}

    # التقسيم على مسار الشكل نفسه، مش على الـid: صفوف راقي id بتاعها uuid
    # ومفيهوش رقم ورقة، والمسار هو اللي بيقول الشكل تابع لإيه.
    by_paper = collections.Counter()
    for rid, ps in bad_rows.items():
        for p in ps:
            parts = p.split('/')
            label = '/'.join(parts[:2]) if len(parts) > 1 else parts[0]
            by_paper[label] += 1

    result = {
        'rows_carrying_figures': len(rows),
        'distinct_paths': len(paths),
        'paths_present': len(paths) - len(missing),
        'paths_missing': len(missing),
        'rows_pointing_at_missing': len(bad_rows),
        'by_paper': dict(by_paper),
        'missing_paths': missing,
        'rows': sorted(bad_rows),
    }
    if '--json' in sys.argv:
        print(json.dumps(result, ensure_ascii=False, indent=1))
    else:
        print('rows carrying figures: %d' % len(rows))
        print('distinct paths: %d | present: %d | missing: %d'
              % (len(paths), len(paths) - len(missing), len(missing)))
        print('rows pointing at a missing object: %d' % len(bad_rows))
        for paper, n in by_paper.most_common():
            print('  %-40s %4d' % (paper, n))
        for p in missing[:20]:
            print('  missing:', p)
    return 1 if missing else 0

if __name__ == '__main__':
    sys.exit(main())
