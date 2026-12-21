#!/usr/bin/env python3
"""Load-time manifest check for the paper-21 figure bundle.

Fails the whole bundle if any referenced file is missing, is one of the
superseded crops, or does not match its VERIFIED.txt line in name, bytes and
pixel dimensions; if a row points at a crop recorded for a different item;
or if the record holds a crop the bundle never references.
Usage:
    python3 manifest_check.py [bundle.jsonl] [VERIFIED.txt] [ROOT]
Exit 0 = every row verified. Exit 1 = bundle must not be loaded.
ROOT is a prefix used when checking a staged copy: the absolute figure path
/downloads/figs/x.png is then looked for at ROOT + that path.
"""
import json, os, re, sys
from PIL import Image

BUNDLE = sys.argv[1] if len(sys.argv) > 1 else '/downloads/moe_bank_load_2026-12-21_p19figs.jsonl'
VERIFIED = sys.argv[2] if len(sys.argv) > 2 else '/downloads/draft19/VERIFIED.txt'
ROOT = sys.argv[3] if len(sys.argv) > 3 else ''
STALE = '/downloads/figs/stale_pre_recut'

pat = re.compile(r'^(q(\d+)[ab]?)\s+(\S+\.png)\s+(\d+)x(\d+)\s+(\d+) B\s+')
ver = {}
for line in open(VERIFIED):
    m = pat.match(line)
    if m:
        ver[m.group(3)] = dict(key=m.group(1), qno=int(m.group(2)),
                               w=int(m.group(4)), h=int(m.group(5)), bytes=int(m.group(6)))

# فحص القصاصات الملغية بيقارن مع فولدر. لو الفولدر مش موجود، الفحص بيمشي على
# مجموعة فاضية وبيطبع PASSED من غير ما يقارن حاجة - وده أسوأ من مفيش فحص،
# لأنه بيدّي طمأنينة كاذبة. الفولدر الناقص = الحزمة مش متحققة.
STALE_DIR = os.environ.get('STALE_DIR', STALE)
if not os.path.isdir(STALE_DIR):
    print('FAILED: stale-crop directory %s is missing - the superseded-crop check cannot run' % STALE_DIR)
    sys.exit(1)
stale_names = set(os.listdir(STALE_DIR))
problems, checked, refd = [], 0, set()
rows = [json.loads(l) for l in open(BUNDLE)]
for r in rows:
    qno = int(r['qno'])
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
