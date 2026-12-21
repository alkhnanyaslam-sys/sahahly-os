#!/usr/bin/env python3
"""Load-time manifest check for the paper-21 figure bundle.

Fails the whole bundle if any referenced file is missing, is one of the
superseded crops, or does not match its VERIFIED.txt line in name, bytes and
pixel dimensions; if a row points at a crop recorded for a different item;
or if the record holds a crop the bundle never references. The superseded
declaration is required (SUPERSEDED <n> in the record, superseded_crops on every
row); a missing superseded directory fails only when the count is above zero.
Usage:
    python3 manifest_check.py [bundle.jsonl] [VERIFIED.txt] [ROOT]
Exit 0 = every row verified. Exit 1 = bundle must not be loaded.
ROOT is a prefix used when checking a staged copy: the absolute figure path
/downloads/figs/x.png is then looked for at ROOT + that path.
"""
import json, os, re, sys
from PIL import Image

if len(sys.argv) < 3:
    print('usage: manifest_check.py <bundle.jsonl> <VERIFIED.txt> [ROOT]')
    sys.exit(2)
BUNDLE = sys.argv[1]
VERIFIED = sys.argv[2]
ROOT = sys.argv[3] if len(sys.argv) > 3 else ''
if ROOT and not os.environ.get('STALE_DIR'):
    STALE = ROOT + '/downloads/figs/stale_pre_recut'
# فولدر القصاصات الملغية بيتقرا من ROOT زي باقي المسارات: الفحص اللي بيدوّر
# على مسار مطلق بينما الملفات متجهزة في مكان تاني بيمشي على مجموعة فاضية
# ويطبع PASSED - وده بالظبط اللي حصل مع ورقة 19 قبل كده.
STALE = os.environ.get('STALE_DIR') or STALE
# بادئة الورقة بتتاخد من أسماء ملفاتها نفسها، مش ثابتة في الملف: النسخة اللي
# كان فيها 'p19_' بتعدّ صفر قصاصة لأي ورقة تانية وتطبع FAIL بحق.
PREFIX = os.environ.get('PAPER_PREFIX') or ''

pat = re.compile(r'^(q(\d+)[ab]?)\s+(\S+\.png)\s+(\d+)x(\d+)\s+(\d+) B\s+')
ver = {}
for line in open(VERIFIED):
    m = pat.match(line)
    if m:
        ver[m.group(3)] = dict(key=m.group(1), qno=int(m.group(2)),
                               w=int(m.group(4)), h=int(m.group(5)), bytes=int(m.group(6)))

problems, checked, refd = [], 0, set()
# --- superseded-crop declaration: required, zero included -------------------
# القصاصة الملغية في حالتين، والسجل لازم يقول أي واحدة: إما محفوظة (البايتات
# موجودة في stale_pre_recut)، أو اتكتبت فوقها في مكانها (مفيش بايتات أصلاً
# ومش هتبقى). التصريح بصفر حالة كاملة، والتصريح بعدد من غير تفصيل حالة ناقص.
# الفايدة الحقيقية في القاعدة التانية: «اتكتبت فوقها» بتتحول من مهرب من الفحص
# لادعاء ممكن الحزمة تتكشف لو كدبت فيه - لو فيه ملف بالاسم ده، الورقة بترسب.
DECL = None
text = open(VERIFIED, encoding='utf-8').read()
md = re.search(r'^SUPERSEDED[ \t]+(\d+)(?:[ \t]+kept=(\d+)[ \t]+overwritten=(\d+))?(?:[ \t]+(.*))?$', text, re.M)
if not md:
    problems.append('VERIFIED.txt carries no SUPERSEDED line in the form "SUPERSEDED <n> kept=<k> overwritten=<m>"')
else:
    total = int(md.group(1))
    kept_n = int(md.group(2)) if md.group(2) is not None else None
    over_n = int(md.group(3)) if md.group(3) is not None else None
    names = [n for n in (md.group(4) or '').split() if n != 'none']
    DECL = dict(total=total, kept=kept_n, overwritten=over_n, names=names)
    if kept_n is None or over_n is None:
        problems.append('SUPERSEDED line does not state both counts: expected "SUPERSEDED <n> kept=<k> overwritten=<m>"')
    elif kept_n + over_n != total:
        problems.append('SUPERSEDED declares %d crops but kept=%d plus overwritten=%d is %d' % (total, kept_n, over_n, kept_n + over_n))

stale_names = set(os.listdir(STALE)) if os.path.isdir(STALE) else set()
if DECL is not None and DECL.get('kept') and not os.path.isdir(STALE):
    problems.append('SUPERSEDED declares %d kept crops but the directory %s is missing' % (DECL['kept'], STALE))
mine = sorted(n for n in stale_names if n.startswith(PREFIX))
if DECL is not None and DECL.get('kept') is not None and DECL['kept'] != len(mine):
    problems.append('SUPERSEDED declares kept=%d but the directory holds %d for this paper: %s' % (DECL['kept'], len(mine), mine or 'none'))

rows = [json.loads(l) for l in open(BUNDLE)]
if not PREFIX:
    for _r in rows:
        _figs = _r.get('figures') or ([{'file': _r['figure_file']}] if _r.get('figure_file') else [])
        if _figs:
            _name = os.path.basename(_figs[0]['file'])
            if '_q' in _name:
                PREFIX = _name.split('_q')[0] + '_'
                break
for r in rows:
    qno = int(r['qno'])
    crops = r.get('superseded_crops')
    if not isinstance(crops, list):
        problems.append('%d: row carries no superseded_crops array' % qno)
    else:
        for entry in crops:
            if not isinstance(entry, dict) or 'name' not in entry or 'disposition' not in entry:
                problems.append('%d: superseded_crops entry is not {name, disposition}' % qno)
                continue
            disp = entry['disposition']
            if disp not in ('kept', 'overwritten'):
                problems.append('%d: disposition %r is not kept or overwritten' % (qno, disp))
            elif disp == 'kept' and entry['name'] not in stale_names:
                problems.append('%d: %s declared kept but the file is not in %s' % (qno, entry['name'], STALE))
            elif disp == 'overwritten' and entry['name'] in stale_names:
                problems.append('%d: %s declared overwritten but the file is present - the archive contradicts the record' % (qno, entry['name']))
        declared = {e.get('name') for e in crops if isinstance(e, dict)}
        if DECL is not None and DECL.get('names') and declared != set(DECL['names']):
            problems.append('%d: row superseded_crops do not match the SUPERSEDED line' % qno)
    figs = r.get('figures') or ([{'file': r['figure_file'], 'role': ''}] if r.get('figure_file') else [])
    if not figs:
        if r.get('needs_figure') is not False:
            problems.append('%d: no figures but needs_figure is not false' % qno)
        if r.get('figure_file'):
            problems.append('%d: no figures but figure_file is set' % qno)
        continue
    if r.get('needs_figure') is not True:
        problems.append('%d: figures listed but needs_figure is not true' % qno)
    if r.get('figure_file') != figs[0]['file']:
        problems.append('%d: figure_file does not point at the first file in the figures array' % qno)
    for i, f in enumerate(figs):
        path = f['file']
        name = os.path.basename(path)
        key = '%d%s' % (qno, 'abcdef'[i] if len(figs) > 1 else '')
        if name in refd:
            problems.append('%s: file %s is referenced twice in the bundle' % (key, name)); continue
        refd.add(name)
        checked += 1
        real = (ROOT + path) if ROOT else path
        if not os.path.isfile(real):
            problems.append('%s: missing file %s' % (key, real)); continue
        if name in stale_names or os.path.dirname(real).endswith('stale_pre_recut'):
            problems.append('%s: references a superseded crop %s' % (key, name)); continue
        v = ver.get(name)
        if v is None:
            problems.append('%s: no VERIFIED.txt line names %s' % (key, name)); continue
        if v['qno'] != qno:
            problems.append('%s: VERIFIED.txt records %s under item %d' % (key, name, v['qno'])); continue
        im = Image.open(real)
        if im.size != (v['w'], v['h']):
            problems.append('%s: %s measures %dx%d, VERIFIED.txt says %dx%d' % (key, name, im.size[0], im.size[1], v['w'], v['h']))
        if os.path.getsize(real) != v['bytes']:
            problems.append('%s: %s is %d bytes, VERIFIED.txt says %d' % (key, name, os.path.getsize(real), v['bytes']))

for name in sorted(set(ver) - refd):
    problems.append('%s: VERIFIED.txt records a crop the bundle never references' % name)

figdir = (ROOT + '/downloads/figs') if ROOT else '/downloads/figs'
orphans = []
if os.path.isdir(figdir):
    for f in sorted(os.listdir(figdir)):
        if f.startswith('p19_') and f.endswith('.png') and 'pageproof' not in f and f not in refd:
            orphans.append(f)

print('superseded declaration: %s' % ('%d kept=%s overwritten=%s' % (DECL['total'], DECL['kept'], DECL['overwritten']) if DECL else 'MISSING'))
print('rows in bundle: %d' % len(rows))
print('figure rows: %d' % sum(1 for r in rows if r.get('figure_file')))
print('no-figure rows: %d' % sum(1 for r in rows if not r.get('figure_file')))
print('figure files referenced: %d' % checked)
print('orphan p19 crops in the figure folder (not referenced, not page proofs): %s' % (orphans or 'none'))
print('problems: %d' % len(problems))
for p in problems:
    print('  FAIL', p)
print('MANIFEST CHECK %s' % ('PASSED - bundle may load' if not problems else 'FAILED - do not load'))
sys.exit(0 if not problems else 1)
