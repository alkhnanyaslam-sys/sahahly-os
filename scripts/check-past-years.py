#!/usr/bin/env python3
"""Check a past-paper key file before anything is loaded from it.

The file this exists for, 2026-12-21: past-years.json from the biology agent
carried ten papers as flat letter arrays. Two of them declared cell_count 49
against 50 letters, and each said in its own gaps note that one cell of band 2
went unread. So the fiftieth letter in those two arrays came from a pad or a
shift, and the file looked complete.

The rule is NOT "letters must equal cell_count". cell_count is derived from the
grid's width and it overcounts by five or six cells on eight of the ten papers,
because a neighbouring grid printed on the same page bleeds into it. The rule
that catches the real defect:

  1. letters must equal mcq_count - the paper's own printed length.
  2. cell_count must not be LESS than mcq_count: that means a cell went unread
     and a letter was padded to fill the gap.
  3. every cell must be one of the four letters, in the paper's own order.
  4. a paper whose essays status is not "read" may not produce essay rows.

Usage: python3 scripts/check-past-years.py /downloads/past-years.json
Exit codes: 0 every paper is loadable as MCQ; 8 a paper is refused, named with
its reason.
"""
import json
import sys

LETTERS = {"أ", "ا", "ب", "ج", "د"}


def main():
    if len(sys.argv) != 2:
        print("usage: check-past-years.py <file.json>")
        return 64
    papers = json.load(open(sys.argv[1], encoding="utf-8"))
    if not isinstance(papers, list):
        print("REFUSED: expected a list of paper objects, got %s" % type(papers).__name__)
        return 8

    refused = []
    notes = []
    for paper in papers:
        test = paper.get("test") or "(no test)"
        letters = paper.get("answers") or []
        mcq = paper.get("mcq_count")
        cells = paper.get("cell_count")
        reasons = []
        if mcq is None:
            reasons.append("no mcq_count: the paper does not say how many items it prints")
        elif len(letters) != mcq:
            reasons.append("%d letters against mcq_count %d" % (len(letters), mcq))
        if cells is not None and mcq is not None and cells < mcq:
            reasons.append("cell_count %d is less than mcq_count %d, so a cell went unread and a"
                           " letter was padded to fill it" % (cells, mcq))
        bad = [(i, x) for i, x in enumerate(letters, 1) if x not in LETTERS]
        if bad:
            reasons.append("%d cells are not one of أ ب ج د: %s" % (len(bad), bad[:5]))
        essays = (paper.get("essays") or {}).get("status")
        # An unread essay block does not refuse the paper: a paper that loads 44 MCQs and no
        # essays is honest. It only forbids essay rows, which the loader simply does not create.
        if essays not in (None, "read"):
            notes.append((test, "essays %r: MCQ only, no essay row may be created" % essays))
        if reasons:
            refused.append((test, paper.get("title_ar"), reasons))

    for test, title, reasons in refused:
        print("REFUSED %s  %s" % (test, title or ""))
        for reason in reasons:
            print("    %s" % reason)
    for test, note in notes:
        print("NOTE    %s  %s" % (test, note))
    ok = len(papers) - len(refused)
    print("\n%d papers loadable as MCQ, %d refused, %d cells in the loadable ones"
          % (ok, len(refused), sum(len(p.get("answers") or []) for p in papers
                                   if (p.get("test") or "") not in {t for t, _, _ in refused})))
    return 8 if refused else 0


if __name__ == "__main__":
    sys.exit(main())
