#!/usr/bin/env python3
"""Build `options_latex` for rows whose plain options carry notation.

Why this exists: the serving gate (`src/lib/question-bank-paper.ts`, isPrintable)
refuses any MCQ option that matches NOTATION (`^ × ÷ √`, superscripts,
subscripts, `10-`) unless `options_latex[i]` holds a non-empty LaTeX copy.
A row without that copy is loaded, counted, and can never print. Every emtehan
loader so far wrote `options` and never `options_latex`, so whole batches
arrived unprintable - 45 questions at 20 Dec, all of them otherwise finished.

What it does: converts the option shapes it recognises, and refuses the rest
rather than guessing. Two checks run before anything is written:

  1. faithfulness - every Arabic token in the plain option must appear in the
     LaTeX (the gate's own rule, latexFaithful);
  2. digit sequence - the digits in the plain option and the digits the LaTeX
     carries must match *by value*, after normalising superscripts, subscripts
     and Arabic-Indic digits. Comparing code points reports false mismatches:
     H2O carries U+2082 while the LaTeX writes "2".

Usage:
  python3 scripts/latex-options.py --batch file.jsonl           # dry run
  python3 scripts/latex-options.py --batch file.jsonl --apply   # PATCH the bank
  python3 scripts/latex-options.py --bank --apply               # every blocked row

The output is a per-row plan; rows the converter cannot handle are listed with
the option that stopped it, and nothing is written for them.
"""

import json
import os
import re
import sys
import urllib.parse
import urllib.request

B = "\\"
SUB = {"₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9"}
SUP = {"⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+"}
AR = {"٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9"}
SUBCH = "".join(SUB)
SUPCH = "".join(SUP)
NOTATION = re.compile(r"[\^×÷√]|[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207b\u207a]|10\s*-")


def normalise(text):
    return "".join(SUP.get(c, SUB.get(c, AR.get(c, c))) for c in (text or ""))


def digits(text):
    return re.findall(r"[0-9]", normalise(text))


def faithful(original, latex):
    """Arabic tokens of the original that the LaTeX lost."""
    return [w for w in re.findall(r"[\u0600-\u06FF]+", original) if w not in latex]


def strip_latex(text):
    text = re.sub(r"\\(text|mathrm|ce)\{([^{}]*)\}", r"\2", text or "")
    text = re.sub(r"\\[a-zA-Z]+", " ", text)
    return text.replace("{", " ").replace("}", " ").replace("$", " ")


SCI = re.compile(r"(?:(\d+(?:\.\d+)?)\s*[×x]\s*)?10([" + re.escape(SUPCH) + r"]+)(?:\s*([^\s،,]+))?")
RAD = re.compile(r"√\(([^()]*)\)|√([0-9]+)")
SENTINEL = "\ue000"


def sci_to_math(match):
    coef, exp, unit = match.group(1), match.group(2), match.group(3)
    out = "$" + (coef + B + "times " if coef else "") + "10^{" + "".join(SUP[c] for c in exp) + "}"
    if unit:
        out += B + " " + B + "text{" + unit + "}"
    return out + "$"


def rad_to_math(match):
    inner = match.group(1) if match.group(1) is not None else match.group(2)
    return "$" + B + "sqrt{" + inner + "}$"


def token_to_math(tok):
    """A chemical-ish token: letters/digits with attached sub/superscript runs."""
    if "^" in tok:
        base, charge = tok.split("^", 1)
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9]*", base):
            return None
        return "$" + base + "^{" + charge.strip() + "}"
    out = ""
    i = 0
    while i < len(tok):
        c = tok[i]
        if c in SUB:
            j = i
            while j < len(tok) and tok[j] in SUB:
                j += 1
            out += "_{" + "".join(SUB[x] for x in tok[i:j]) + "}"
            i = j
            continue
        if c in SUP:
            j = i
            while j < len(tok) and tok[j] in SUP:
                j += 1
            out += "^{" + "".join(SUP[x] for x in tok[i:j]) + "}"
            i = j
            continue
        if c.isascii() and c.isalnum():
            out += c
            i += 1
            continue
        return None
    return "$" + out + "$"


def convert(option):
    """Return (latex, ok, unknown_tokens). Only converts what it recognises."""
    spans = []

    def keep(match):
        spans.append(match.group(0))
        return SENTINEL + str(len(spans) - 1) + "\ue001"

    text = SCI.sub(sci_to_math, option)
    text = RAD.sub(rad_to_math, text)
    # protect the math spans: they contain spaces, and the token split below
    # would tear them apart (that bug produced false "unknown" reports).
    text = re.sub(r"\$[^$]*\$", keep, text)
    out = []
    unknown = []
    for part in re.split(r"(\s+|[،,:؛]|\(|\)|✓|✗|\.)", text):
        if not part:
            continue
        m = re.fullmatch(SENTINEL + r"(\d+)\ue001", part)
        if m:
            out.append(spans[int(m.group(1))])
            continue
        if re.fullmatch(r"[A-Za-z][^\s]*", part) and re.search("[" + re.escape(SUBCH + SUPCH) + r"^]", part):
            conv = token_to_math(part)
            if conv:
                out.append(conv)
                continue
            unknown.append(part)
            out.append(part)
            continue
        if re.search("[" + re.escape(SUBCH + SUPCH) + r"^×√]", part):
            unknown.append(part)
            out.append(part)
            continue
        out.append(part)
    latex = "".join(out)
    return latex, (not unknown and latex != option), unknown


def env_from(path):
    env = {}
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            env[k] = v.strip().strip('"')
    return env


def bank_rows(url, key, params):
    out = []
    offset = 0
    while True:
        p = dict(params)
        p.update({"limit": "1000", "offset": str(offset), "order": "id"})
        req = urllib.request.Request(url + "/rest/v1/question_bank?" + urllib.parse.urlencode(p),
                                     headers={"apikey": key, "Authorization": "Bearer " + key})
        page = json.load(urllib.request.urlopen(req, timeout=120))
        out += page
        if len(page) < 1000:
            return out
        offset += 1000


def blocked_indexes(options, latex):
    bad = []
    for i, option in enumerate(options or []):
        if not isinstance(option, str) or not NOTATION.search(option):
            continue
        have = latex[i] if isinstance(latex, list) and i < len(latex) else None
        if not (isinstance(have, str) and have.strip()):
            bad.append(i)
    return bad


def main():
    args = sys.argv[1:]
    apply = "--apply" in args
    env = env_from(os.environ.get("ENV_FILE", ".env.local"))
    url = env["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
    key = env["SUPABASE_SERVICE_ROLE_KEY"]

    if "--batch" in args:
        path = args[args.index("--batch") + 1]
        raw = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
        rows = [{"bank_row_id": r["bank_row_id"],
                 "options": r.get("options_ar") or r.get("options") or [],
                 "options_latex": r.get("options_latex")} for r in raw]
    elif "--bank" in args:
        rows = bank_rows(url, key, {"select": "bank_row_id,options,options_latex"})
    else:
        raise SystemExit("give --batch FILE or --bank")

    plan = []
    manual = []
    for row in rows:
        bad = blocked_indexes(row.get("options"), row.get("options_latex"))
        if not bad:
            continue
        latex = list(row.get("options_latex") or ["" for _ in row["options"]])
        latex += [""] * (len(row["options"]) - len(latex))
        problems = []
        for i in bad:
            conv, ok, unknown = convert(row["options"][i])
            latex[i] = conv
            if not ok:
                problems.append((i, row["options"][i], unknown))
                continue
            missing = faithful(row["options"][i], conv)
            if missing:
                problems.append((i, row["options"][i], "lost " + ",".join(missing)))
            elif digits(row["options"][i]) != digits(strip_latex(conv)):
                problems.append((i, row["options"][i], "digit sequence changed"))
        if problems:
            manual.append((row["bank_row_id"], problems))
        else:
            plan.append({"bank_row_id": row["bank_row_id"], "options_latex": latex})

    print("rows to convert:", len(plan), "| need a human:", len(manual))
    for bid, problems in manual:
        print("  MANUAL", bid, problems[:3])
    if not apply:
        print("dry run")
        return
    for item in plan:
        req = urllib.request.Request(
            url + "/rest/v1/question_bank?bank_row_id=eq." + urllib.parse.quote(item["bank_row_id"]),
            data=json.dumps({"options_latex": item["options_latex"]}, ensure_ascii=False).encode(),
            method="PATCH",
            headers={"apikey": key, "Authorization": "Bearer " + key,
                     "Content-Type": "application/json", "Prefer": "return=minimal"})
        urllib.request.urlopen(req, timeout=120)
    print("PATCHED", len(plan))


if __name__ == "__main__":
    main()
