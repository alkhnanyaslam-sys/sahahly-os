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
STALE = '/downloads/figs/stale_pre_recut'
PREFIX = 'p19_'

pat = re.compile(r'^(q(\d+)[ab]?)\s+(\S+\.png)\s+(\d+)x(\d+)\s+(\d+) B\s+')
ver = {}
for line in open(VERIFIED):
    m = pat.match(line)
    if m:
        ver[m.group(3)] = dict(key=m.group(1), qno=int(m.group(2)),
                               w=int(m.group(4)), h=int(m.group(5)), bytes=int(m.group(6)))

problems, checked, refd = [], 0, set()
# --- superseded-crop declaration: required, zero included -------------------
# An empty set and a lost directory look identical from outside, so the paper
# must state its count in the record and in every bundle row, and the count must
# agree with the files actually present. A missing directory is a failure, not a pass.
DECL = None
md = re.search(r'^SUPERSEDED[ \t]+(\d+)(?:[ \t]+(\S.*))?$', open(VERIFIED, encoding='utf-8').read(), re.M)
if not md:
    problems.append('VERIFIED.txt carries no SUPERSEDED line: this paper does not state how many superseded crops it holds')
else:
    DECL = (int(md.group(1)), [n for n in (md.group(2) or '').split() if n != 'none'])
# A zero declaration is a complete statement: there is nothing to look for, so a
# missing directory is fine and the check passes for the right reason. Above zero
# the directory is part of the claim, and its absence is a failure - that is the
# difference between 'none' and 'I do not know'.
if not os.path.isdir(STALE):
    if DECL is None or DECL[0] > 0:
        problems.append('the superseded-crop directory %s is missing, so the superseded check cannot run' % STALE)
    stale_names = set()
else:
    stale_names = set(os.listdir(STALE))
mine = sorted(n for n in stale_names if n.startswith(PREFIX))
if DECL is not None and (DECL[0] != len(mine) or sorted(DECL[1]) != mine):
    problems.append('SUPERSEDED declares %d %s, the directory holds %d %s for this paper' % (DECL[0], DECL[1] or 'none', len(mine), mine or 'none'))
rows = [json.loads(l) for l in open(BUNDLE)]
for r in rows:
    qno = int(r['qno'])
    if not isinstance(r.get('superseded_crops'), list):
        problems.append('%d: row carries no superseded_crops array' % qno)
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

print('superseded declaration: %s' % ('%d %s' % (DECL[0], DECL[1] or 'none') if DECL else 'MISSING'))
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
