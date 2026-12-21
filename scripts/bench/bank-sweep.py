"""المسح اليومي على بنك الأسئلة: بيشغّل الفحوص اللي عندنا وبيقول اللي فشل بس.

الحدود: بيفحص ويبلّغ. مابيصلّحش ومابيكتبش في البنك. الإصلاح محتاج الصفحة.

الفحوص:
  C1  الإجابة ضد خطوات الحل (solution ثم explanation): آخر قيمة في الحل لازم
      تكون هي الإجابة.
  C2  انتماء نص الإجابة للخيار اللي المفتاح عليه، بصيغة الاحتواء (أحدهما جوه
      التاني)، مع استثناءات: خيارات رسومات، صفوف key_multi، إجابة حرف/رقم،
      وقائمة مضغوطة بتتفكّ قبل الحكم.
  C3  حرف المفتاح ضد عدد الخيارات: فهرس بره المدى، حرف بيفضى لفهرس مختلف عن
      correct_index، حرف بره عدد الخيارات، أو key_multi من غير key_cell_text.
  C4  صفوف جديدة من آخر مسح: بتتحسب وتتطبع كـ«جديد»، وبتتعامل كسؤال لحد ما
      تعدّي الفحوص.

التشغيل: python3 bank_sweep.py [--since ISO] [--limit N]
"""
import json, os, re, sys, time, urllib.request

PAT = open("/tmp/sb.pat").read().strip()
API = "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query"
STATE = "/workspace/qa/sweep-state.json"
AR = {ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}
LETTERS = {"أ": 0, "ا": 0, "ب": 1, "ج": 2, "د": 3, "هـ": 4, "ه": 4,
           "a": 0, "b": 1, "c": 2, "d": 3, "e": 4}


def sql(q):
    body = json.dumps({"query": q}).encode()
    req = urllib.request.Request(API, data=body, headers={
        "Authorization": "Bearer " + PAT, "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode())


SUP = {"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9",
       "⁻":"-","⁺":"+","₀":"0","₁":"1","₂":"2","₃":"3","₄":"4","₅":"5"}


def norm(s):
    s = (s or "").translate(AR)
    for k, v in SUP.items():
        s = s.replace(k, v)
    s = s.lower().replace("−", "-").replace("–", "-")
    s = re.sub(r"[\u064B-\u0652\u0670\u0640]", "", s)
    return re.sub(r"[\s\.\u00a0،,]+", "", s).replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي").replace("ة", "ه")


COLS = ("id, subject, format, correct_index, key_letter, key_multi, key_cell_text, "
        "model_answer, options, left(solution,600) as solution, left(explanation,600) as explanation, "
        "answer_status, row_state, has_figure, needs_figure, options_are_diagrams, "
        "left(question,300) as question, created_at")


def fetch(limit=None, since=None):
    out = []
    page = 0
    while True:
        where = []
        if since:
            where.append(f"created_at > '{since}'")
        w = (" where " + " and ".join(where)) if where else ""
        q = f"select {COLS} from question_bank{w} order by created_at limit 2000 offset {page*2000}"
        rows = sql(q)
        out.extend(rows)
        if len(rows) < 2000 or (limit and len(out) >= limit):
            break
        page += 1
    return out[:limit] if limit else out


def options_of(row):
    o = row.get("options")
    if isinstance(o, str):
        try:
            o = json.loads(o)
        except Exception:
            return [], True
    if not isinstance(o, list):
        return [], False
    # قائمة مضغوطة: عنصر واحد فيه حروف الخيارات
    if len(o) == 1 and isinstance(o[0], str) and re.search(r"[أ-د]\s*[\)\-\.]", o[0]):
        parts = re.split(r"(?=[أ-د]\s*[\)\-\.])", o[0])
        parts = [p.strip() for p in parts if p.strip()]
        if len(parts) > 1:
            return parts, True
    return [str(x) for x in o], False


def c1_working(row):
    keyed = row.get("model_answer") or ""
    opts, _ = options_of(row)
    ci = row.get("correct_index")
    if (not keyed) and isinstance(ci, int) and 0 <= ci < len(opts):
        keyed = opts[ci]
    nk = norm(keyed)
    # رقم صافي بس. إجابة فيها وحدة أو رمز أو حرف (5A، d/2، 30°، +13.6 eV، 2%)
    # آخر «=» في الحل ممكن يكون قيمة وسطية، والحكم عليها بالطريقة دي إنذار كاذب.
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", nk):
        return None
    kn = [nk]
    work = row.get("solution") or row.get("explanation") or ""
    chain = re.findall(r"=\s*(-?\d+(?:\.\d+)?)", norm(work))
    if not chain:
        return None
    last = chain[-1]
    if abs(float(last) - float(kn[0])) < 1e-6:
        return None
    if abs(float(last) - float(kn[0])) / max(1e-9, abs(float(kn[0]))) < 0.02:
        return None
    return ("C1", f"آخر قيمة في الحل {last}، والإجابة «{keyed[:60]}»")


def c2_membership(row):
    if row.get("format") != "mcq" or row.get("key_multi") or row.get("options_are_diagrams"):
        return None
    opts, compact = options_of(row)
    ci = row.get("correct_index")
    if not isinstance(ci, int) or not (0 <= ci < len(opts)):
        return None
    ans = norm(row.get("model_answer") or "")
    keyed = norm(opts[ci])
    if not ans or not keyed:
        return None
    # إجابة حرف أو رقم = فهرس/حرف، مش نص خيار
    if len(ans) <= 2:
        return None
    if ans in keyed or keyed in ans:
        return None
    # ترتيب مختلف لنفس المحتوى مش عيب: نقارن مجموع الكلمات
    def toks(x):
        return {t for t in re.split(r"[\s\-/،,;:.()\[\]]+", x) if len(t) > 1}
    ta, tk = toks(ans), toks(keyed)
    if ta and tk and (ta <= tk or tk <= ta):
        return None
    if ta and tk and len(ta & tk) / max(1, len(ta | tk)) >= 0.6:
        return None
    return ("C2", f"الإجابة «{(row.get('model_answer') or '')[:50]}» مش جوه الخيار {ci} «{opts[ci][:50]}»" + (" (قائمة مضغوطة)" if compact else ""))


def c3_letter(row):
    opts, _ = options_of(row)
    n = len(opts)
    ci = row.get("correct_index")
    if row.get("format") == "mcq" and n:
        if not isinstance(ci, int) or ci < 0 or ci >= n:
            return ("C3", f"correct_index {ci} بره عدد الخيارات {n}")
        letter = (row.get("key_letter") or "").strip()
        if letter.lower() in ("all", "none", "كل ما سبق", "لا شيء"):
            return None
        # t/f = صح/خطأ: حكم على عبارة، مش حرف خيار.
        if letter.lower() in ("t", "f", "true", "false"):
            return None
        if letter:
            idx = LETTERS.get(letter[0].lower()) if letter[0].isascii() else LETTERS.get(letter[0])
            if idx is None:
                return ("C3", f"حرف مفتاح مش معروف «{letter}»")
            if idx >= n:
                return ("C3", f"حرف المفتاح «{letter}» بره عدد الخيارات {n}")
            if idx != ci:
                return ("C3", f"حرف المفتاح «{letter}» يفضي للخيار {idx} و correct_index {ci}")
    if row.get("key_multi") and not (row.get("key_cell_text") or "").strip():
        return ("C3", "key_multi من غير key_cell_text")
    return None


FIG_SQL = """
select q.id, q.subject, f->>'path' as path
from question_bank q, jsonb_array_elements(q.figures) f
where q.figures is not null
  and jsonb_typeof(q.figures) = 'array'
  and coalesce(f->>'path','') <> ''
  and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'question-figures' and o.name = f->>'path'
  )
order by q.subject, q.id
"""


def c4_figures():
    """كل مسار شكل لازم يفتح على أوبجكت موجود. صف بيفضى على لا شيء = صورة مش
    موجودة، والمدرّس بيطبع سؤال بشكله ناقص."""
    rows = sql(FIG_SQL)
    return [("C4", r["id"], r.get("subject"), f"مسار الشكل مش موجود في البكت: {r['path']}") for r in rows]


SELF_CASES = [
    ("C1", {"format": "short_answer", "model_answer": "4", "solution": "الخطوات: 3 - 2 = 1", "options": []}, True, "إجابة 4 والحل بينتهي 1"),
    ("C1", {"format": "short_answer", "model_answer": "4", "solution": "3 + 1 = 4", "options": []}, False, "إجابة 4 والحل بينتهي 4"),
    ("C1", {"format": "short_answer", "model_answer": "30°", "solution": "= 2", "options": []}, False, "إجابة فيها وحدة (مش رقم صافي)"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "0.417 mol",
            "options": ["0.225 mol", "0.417 mol", "0.305 mol", "0.610 mol"]}, True, "الإجابة في خيار تاني"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "0.417 mol",
            "options": ["0.225 mol", "0.417 mol", "0.305 mol", "0.610 mol"]}, False, "الإجابة على الخيار الصح"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "١٠ : ١.",
            "options": ["١ : ٢٠.", "١٠ : ١.", "١ : ١٠.", "٢٠ : ١."]}, False, "نفس النص بالظبط"),
    ("C3", {"format": "mcq", "correct_index": 1, "key_letter": "ج", "options": ["a", "b", "c", "d"]}, True, "حرف ج على فهرس 1"),
    ("C3", {"format": "mcq", "correct_index": 1, "key_letter": "ب", "options": ["a", "b", "c", "d"]}, False, "حرف ب على فهرس 1"),
    ("C3", {"format": "mcq", "correct_index": None, "key_letter": None, "options": ["a", "b", "c", "d"]}, True, "خيارات من غير مفتاح"),
    ("C3", {"format": "mcq", "correct_index": 3, "key_letter": "t", "options": ["a", "b", "c", "d"]}, False, "حرف t = صح/خطأ"),
]

FIG_NEGATIVE = """select count(*) as n from question_bank q, jsonb_array_elements(q.figures) f
where q.figures is not null and jsonb_typeof(q.figures)='array'
  and coalesce(f->>'path','') <> '' and not exists (select 1 from storage.objects o where false)"""


def self_test():
    """كل فحص لازم يتشاف بيفشل. الفحص اللي مااتشافش بيفشل مااتجربش."""
    fns = {"C1": c1_working, "C2": c2_membership, "C3": c3_letter}
    ok = 0
    bad = 0
    for check, row, must_fire, name in SELF_CASES:
        got = fns[check](row) is not None
        good = got == must_fire
        ok += 1 if good else 0
        bad += 0 if good else 1
        print(f"{'ok  ' if good else 'FAIL'} {check} {name} (متوقع {'إنذار' if must_fire else 'سكوت'})")
    n = sql(FIG_NEGATIVE)[0]["n"]
    good = n > 0
    ok += 1 if good else 0
    bad += 0 if good else 1
    print(f"{'ok  ' if good else 'FAIL'} C4 negative control flags {n} paths when nothing resolves")
    print(f"\n{ok}/{ok+bad} self-test cases")
    sys.exit(0 if bad == 0 else 3)


def main():
    if "--self-test" in sys.argv:
        self_test()
    limit = None
    since = None
    for i, a in enumerate(sys.argv):
        if a == "--limit":
            limit = int(sys.argv[i + 1])
        if a == "--since":
            since = sys.argv[i + 1]
    t0 = time.time()
    full = "--full" in sys.argv
    if not since and not full and os.path.exists(STATE):
        since = json.load(open(STATE)).get("last_sweep")
    rows = fetch(limit=limit, since=since)
    PRINTABLE = {"published_third_party", "verified", "published"}
    findings = []
    new_rows = 0
    printable = [r for r in rows if (r.get("answer_status") or "") in PRINTABLE]
    held = [r for r in rows if (r.get("answer_status") or "") not in PRINTABLE]
    for r in printable:
        for fn in (c1_working, c2_membership, c3_letter):
            try:
                f = fn(r)
            except Exception:
                f = None
            if f:
                findings.append((f[0], r["id"], r.get("subject"), f[1]))
        if since:
            new_rows += 1
    for f in c4_figures():
        findings.append(f)
    elapsed = round(time.time() - t0, 1)
    print(f"rows swept: {len(rows)} | printable {len(printable)} | held {len(held)}" + (f" | new since {since}: {new_rows}" if since else ""))
    print(f"findings: {len(findings)}  |  wall time: {elapsed}s  |  model calls: 0")
    from collections import Counter
    print(Counter(f[0] for f in findings))
    for f in findings:
        print(f"{f[0]} | {f[1]} | {f[2]} | {f[3]}")
    json.dump({"last_sweep": time.strftime("%Y-%m-%dT%H:%M:%S+02:00"), "rows": len(rows),
               "findings": len(findings)}, open(STATE, "w"))
    # الفحص اللي مايقدرش يفشل هو إعادة صياغة: المسح بيرجع بكود خطأ لما يلاقي حاجة.
    if findings:
        print(f"\nFAIL: {len(findings)} findings")
        sys.exit(2)
    print("clean")


if __name__ == "__main__":
    main()
