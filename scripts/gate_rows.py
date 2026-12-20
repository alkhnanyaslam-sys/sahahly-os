#!/usr/bin/env python3
"""Run the load gate on a row file before anything loads.

Every loader calls this first: `require_clean(path)`. The gate is
`src/lib/load-gate.ts` (checkLoadRow) run through tsx, the same code the quiz
path uses. It never repairs and never deletes: it says which rows would hold and
why, writes them to `<file>.holds.jsonl`, and returns non-zero.

A row file that would hold stops at the door instead of landing in the bank.
"""
import os, subprocess, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSX = os.path.join(REPO, "node_modules", ".bin", "tsx")
GATE = os.path.join(REPO, "scripts", "bench", "load-gate.ts")


def _normalise(path: str) -> str:
    """Feed the gate the bank's column names.

    Ingest files carry `requires_figure`; the gate reads `needs_figure`. A file
    that spells it the other way passes the gate silently - the same shape as
    every other mapping defect found tonight. Rows are copied with the alias
    added and nothing else touched.
    """
    import json, tempfile
    out, changed = [], False
    for line in open(path, encoding="utf-8"):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            out.append(line.rstrip("\n"))
            continue
        if "needs_figure" not in row and "requires_figure" in row:
            row["needs_figure"] = row["requires_figure"]
            changed = True
        out.append(json.dumps(row, ensure_ascii=False))
    if not changed:
        return path
    fd, tmp = tempfile.mkstemp(suffix=".jsonl")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write("\n".join(out) + "\n")
    return tmp


def run(path: str) -> int:
    if not os.path.exists(TSX):
        print("gate: tsx is not installed; run `pnpm add -D tsx`", file=sys.stderr)
        return 2
    holds = os.path.splitext(path)[0] + ".holds.jsonl"
    path = _normalise(path)
    proc = subprocess.run([TSX, GATE, path, "--out", holds],
                          cwd=REPO, capture_output=True, text=True)
    sys.stdout.write(proc.stdout)
    if proc.stderr.strip():
        sys.stderr.write(proc.stderr)
    if proc.returncode != 0:
        print(f"gate: rows would hold; see {holds}. Refusing to load.", file=sys.stderr)
    return proc.returncode


def require_clean(path: str) -> None:
    """Raise SystemExit when the row file has rows that would hold."""
    code = run(path)
    if code != 0:
        raise SystemExit(code)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("usage: scripts/gate_rows.py <rows.jsonl>", file=sys.stderr)
        raise SystemExit(2)
    raise SystemExit(run(sys.argv[1]))
