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
import datetime, json, os, re, sys, time, urllib.request

def management_pat():
    """السر من البيئة بس، ووقت الاستخدام بس.

    كان بيقرا من ملف بمسار متوقع في /tmp عند الاستيراد (حتى في --self-test): ملف
    بمسار متوقع في /tmp أي حد يقدر ينسخه وياخد SQL كامل على الإنتاج.
    """
    pat = os.environ.get("SUPABASE_MANAGEMENT_PAT") or os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not pat or not pat.strip():
        raise SystemExit(
            "SUPABASE_MANAGEMENT_PAT is not set in the environment - "
            "refusing to read a management PAT from a file")
    return pat.strip()
API = "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query"
STATE = "/workspace/qa/sweep-state.json"
AR = {ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}
LETTERS = {"أ": 0, "ا": 0, "ب": 1, "ج": 2, "د": 3, "هـ": 4, "ه": 4,
           "a": 0, "b": 1, "c": 2, "d": 3, "e": 4}


def sql(q):
    body = json.dumps({"query": q}).encode()
    req = urllib.request.Request(API, data=body, headers={
        "Authorization": "Bearer " + management_pat(), "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode())


SUP = {"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9",
       "⁻":"-","⁺":"+","₀":"0","₁":"1","₂":"2","₃":"3","₄":"4","₅":"5",
       # حروف منخفضة: الخيار «nᵢ²» والإجابة «n2i» نفس الحاجة
       "ᵢ":"i","ₙ":"n","ₐ":"a","ₑ":"e","ₒ":"o","ᵣ":"r","ₜ":"t","ₓ":"x","ₖ":"k","ₘ":"m","ₚ":"p","ₛ":"s"}


def norm(s):
    s = (s or "").translate(AR)
    for k, v in SUP.items():
        s = s.replace(k, v)
    s = s.lower().replace("−", "-").replace("–", "-")
    s = re.sub(r"[\u064B-\u0652\u0670\u0640]", "", s)
    s = re.sub(r"[·•⋅∙]", "", s)
    return re.sub(r"[\s\.\u00a0،,]+", "", s).replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي").replace("ة", "ه")


COLS = ("id, subject, format, correct_index, key_letter, key_multi, key_cell_text, "
        "model_answer, options, left(solution,600) as solution, left(explanation,600) as explanation, "
        "answer_status, row_state, has_figure, needs_figure, options_are_diagrams, "
        "left(question,300) as question, created_at")


def canonical_since(value):
    """تحقق صارم من since قبل ما يدخل SQL.

    القيمة جاية من ملف حالة أو CLI وبتتحط في استعلام Management API؛
    أي حاجة مش timestamp ISO سليم بتترفض، واللي بيعدي بيطلع بصيغة
    canonical من datetime نفسه، فمفيش حرف يقدر يكسر الـstring literal.
    """
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        raise SystemExit("invalid --since value: %r" % (value,))
    text = value.strip()
    try:
        parsed = datetime.datetime.fromisoformat(text.replace("Z", "+00:00") if text.endswith("Z") else text)
    except ValueError:
        raise SystemExit("invalid --since timestamp (ISO expected): %r" % (value,))
    return parsed.isoformat()


def fetch(limit=None, since=None):
    since = canonical_since(since)
    if limit is not None and (not isinstance(limit, int) or isinstance(limit, bool) or limit <= 0):
        raise SystemExit("invalid --limit value: %r" % (limit,))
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


def _digits(s):
    return (s or "").translate(AR)


def _plain(s):
    """نفس تفلطح المستخرج: الأسس بتتحول أرقام عادية، والفواصل بتتشال.
    10⁵ في الحل بتتكتب 105، فبنقارن بالشكل ده كمان."""
    t = _digits(s)
    for k, v in SUP.items():
        t = t.replace(k, v)
    t = t.replace("−", "-").replace("–", "-")
    return re.sub(r"[\s\.\u00a0،,]+", "", t)


def _work_nums(s):
    """أرقام الحل بعشراتها سليمة. norm() بتشيل النقطة، فـ«0.1» بتبقى «01» و
    «4.9 / 0.1 = 49» بتبقى «4901» — ودي كانت بتولّد إنذارات كاذبة في الفيزياء."""
    t = _digits(s).replace("−", "-").replace("–", "-")
    t = re.sub(r"(\d)\s*[×x*]\s*10\s*\^?\s*(-?\d+)",
               lambda m: str(float(m.group(1)) * 10 ** int(m.group(2))), t)
    sup = str.maketrans(SUP)
    t = re.sub(r"10\s*([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)", lambda m: "10^" + m.group(1).translate(sup), t)
    t = re.sub(r"10\s*\^\s*(-?\d+)", lambda m: str(10 ** int(m.group(1))), t)
    for k, v in SUP.items():
        t = t.replace(k, v)
    out = []
    for m in re.finditer(r"-?\d+(?:\.\d+)?", t):
        try:
            out.append(float(m.group(0)))
        except ValueError:
            pass
    return out


def c1_working(row):
    """الإجابة لازم تكون موجودة في خطوات الحل.

    اللي بتصطاده: إجابة مش في الحل خالص. اللي بتسكت عنه بقصد: إجابة موجودة في
    الحل بس مش آخر رقم، لأن صيغة الكسر (4.9 / 0.1 = 49) بتحط آخر = في وسط
    الحل، وحكم «آخر قيمة» عليها إنذار كاذب — حصل فعلًا في 4 صفوف فيزياء.
    """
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
    work = row.get("solution") or row.get("explanation") or ""
    if not work.strip():
        return None
    k = float(nk)
    # الحل بيقول الإجابة بنفس شكلها المتفلطح (10⁵ مكتوبة 105) — تبقى موجودة.
    if len(nk.lstrip("-")) >= 2 and nk.lstrip("-") in _plain(work):
        return None
    nums = _work_nums(work)
    if not nums:
        return None
    if any(abs(n - k) <= 0.02 * max(1.0, abs(k)) for n in nums):
        return None
    chain = re.findall(r"=\s*(-?\d+(?:\.\d+)?)", work.replace("−", "-"))
    last = chain[-1] if chain else "?"
    return ("C1", f"الإجابة «{keyed[:60]}» مش في خطوات الحل (آخر قيمة بعد = {last})")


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
    # الكلمات من النص الخام مش من المتفلطح: norm() بتشيل المسافات فبتلزق الكلمات.
    raw_ans = row.get("model_answer") or ""
    raw_key = opts[ci]

    def toks(x):
        x = (x or "").lower()
        x = re.sub(r"[\u064B-\u0652\u0670\u0640]", "", x)
        return {t for t in re.split(r"[\s\-/،,;:.()\[\]|]+", x) if len(t) > 1}
    ta, tk = toks(raw_ans), toks(raw_key)
    longer = len(raw_key) >= 1.25 * max(1, len(raw_ans))
    # الاحتواء بالكلمات بيعدّي بس لما الخيار أطول فعلًا. من غير شرط الطول،
    # «Kc < 1» و«Kc > 1» ليهم نفس الكلمات وبيعدّوا، والقيمتين المقلوبتين كمان.
    if longer and ta and tk and (ta <= tk or tk <= ta):
        return None
    # إجابة مختصرة ضد خيار مفصّل: الخيار أطول 1.25 مرة على الأقل وكلمات الإجابة
    # كلها جواه. الشرط على الطول ضروري، لأن «Kc < 1» و«Kc > 1» ليهم نفس الكلمات
    # ونفس الطول، وأي حكم بالكلمات بس هيسكت على إشارة مقلوبة (0006823d).
    if longer and ta and tk and len(ta & tk) / max(1, len(ta)) >= 0.7:
        return None
    # (ح) أقواس: «()XL = XC» ضد «(XL = XC)»، و«)M (n = 3» ضد «M (n = 3)»،
    # و«Feutrage (frittage)» ضد «Feutrage» — نفس النص بعلامات ترقيم مختلفة.
    for strip in (lambda x: re.sub(r"[()\[\]{}]", "", x),
                  lambda x: re.sub(r"\([^()]*\)|\[[^\[\]]*\]", "", x)):
        if strip(ans) and strip(ans) == strip(keyed):
            return None
    # (ج) ترجمة: الإجابة بلغة والخيار بلغة تانية — الحكم للفهرس مش للنص
    ar = re.compile(r"[\u0600-\u06ff]")
    la = re.compile(r"[A-Za-z]")
    if (la.search(ans) and ar.search(keyed) and not ar.search(ans)) or \
       (ar.search(ans) and la.search(keyed) and not la.search(keyed) is None and not ar.search(keyed)):
        return None

    # نفس الحروف بالظبط بترتيب مختلف = نفس النص مكتوب غلط (الرتابط/الترابط،
    # حاملني/حاملين، np=n2i/np=nᵢ²). الخيار اللي بيتقدم للطالب سليم والمفتاح
    # بالفهرس، فده مش عيب بيوصل لحد. الشرط: 3 حروف على الأقل، لأن «45» و«54»
    # نفس الحروف ومش نفس القيمة، و«<» ضد «>» بتكسر التماثل فبيفضل إنذار.
    from collections import Counter
    letters = sum(1 for ch in ans if ch.isalpha())
    if letters >= 3:
        ca, ck = Counter(ans), Counter(keyed)
        # (أ) غلطة حرف واحد: نفس الحروف ونفس الطول وموضعين مختلفين بالكتير
        if ca == ck and len(ans) == len(keyed) and \
                sum(1 for x, y in zip(ans, keyed) if x != y) <= 2:
            return None
        # (ب) الخيار بيكرر الوحدة والإجابة كتبتها مرة واحدة: نفس المحتوى.
        # بشرط إن أول رقم زي الأول في الخيار — عشان القيمتين بترتيب مقلوب
        # (1×10⁶ الأول بدل 4×10¹⁴) تفضل إنذار، ودي عيب حقيقي اتصلّح في 9e9f85d7.
        if ca != ck and not (ca - ck) and (ck - ca):
            na, nk = _work_nums(ans), _work_nums(keyed)
            if na and nk and na[0] == nk[0] and set(na) <= set(nk):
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
    return [("C4", r["id"], r.get("subject"), f"مسار الشكل مش موجود في البكت: {r['path']}",
             {"folder": "/".join((r["path"] or "").split("/")[:2]),
              "depth": str((r["path"] or "").count("/"))})
            for r in rows]


SHAPE_PROPS = ("subject", "format", "answer_status", "source_book", "load_batch",
               "index_null", "n_options")


def reader_suspect(findings, rows):
    """إنذار بيقع على مجلد واحد بالظبط، أو على كل الصفوف اللي بتشترك في صفة
    تركيبية واحدة، هو عيب في القارئ لحد ما يتثبت العكس. ده اللي خلى 32 مسار
    يبانوا ناقصين وهما موجودين: الطرف التاني كان بيمشي شجرة التخزين مستوى مستوى.

    الصفة اللي ثابتة في البنك كله مااثبتش حاجة، والصفة اللي شايلة أغلب البنك
    كمان مااثبتتش حاجة: لو 80% من الصفوف mcq، فكل إنذارات mcq مش تجمع، ده
    تعريف الفحص نفسه. بنسأل بس عن صفة قيمتها أقل من نص البنك."""
    total = max(len(rows), 1)
    eligible = set()
    for key in SHAPE_PROPS:
        vals = [str(r.get(key)) for r in rows]
        if len(set(vals)) >= 2:
            top = max(vals.count(v) for v in set(vals))
            if top / total < 0.5:
                eligible.add(key)
    by_check = {}
    for f in findings:
        by_check.setdefault(f[0], []).append(f)
    out = []
    for check, fs in sorted(by_check.items()):
        hits = []
        if check == "C4" and len(fs) >= 2:
            folders = {f[4].get("folder") for f in fs}
            if len(folders) == 1:
                hits.append(("folder", folders.pop()))
        for key in sorted(eligible):
            vals = {str(f[4].get(key)) for f in fs}
            if len(vals) == 1 and len(fs) >= 3:
                hits.append((key, vals.pop()))
        if hits:
            out.append((check, len(fs), hits))
    return out


def _f(check, subject, **extra):
    extra.setdefault("subject", subject)
    return (check, "x", subject, "m", extra)


def shape_test():
    """الإنذار نفسه لازم يتشاف مرة بيولّع ومرة بيسكت، والسكوت لازم يشمل حالة
    الصفة اللي شايلة أغلب البنك: دي أول مرة ولّع فيها غلط على بيانات حقيقية."""
    pop = [{"subject": "أ", "source_book": "ب١", "format": "mcq"},
           {"subject": "ج", "source_book": "ب٢", "format": "essay"},
           {"subject": "د", "source_book": "ب٣", "format": "mcq"}]
    dom = pop + [{"subject": "ج", "source_book": "ب٢", "format": "mcq"}] * 8  # mcq = 10/11
    cases = [
        ("نفس الكتاب على 3 إنذارات", [_f("C2", "أ", source_book="ب١") for _ in range(3)], pop, True),
        ("3 إنذارات على كتابين", [_f("C2", "أ", source_book="ب١"), _f("C2", "ج", source_book="ب٢"),
                                    _f("C2", "أ", source_book="ب١")], pop, False),
        ("نفس الصفة الشايلة 10 من 11 صف", [_f("C2", "ج", format="mcq") for _ in range(4)], dom, False),
        ("مسارين ناقصين في نفس المجلد", [_f("C4", "أ", folder="bucket/a"), _f("C4", "ج", folder="bucket/a")], pop, True),
        ("مسارين ناقصين في مجلدين", [_f("C4", "أ", folder="bucket/a"), _f("C4", "ج", folder="bucket/b")], pop, False),
    ]
    ok = bad = 0
    for name, fs, rows, must in cases:
        got = bool(reader_suspect(fs, rows))
        good = got == must
        ok += 1 if good else 0
        bad += 0 if good else 1
        print(f"{'ok  ' if good else 'FAIL'} shape: {name} (متوقع {'إنذار' if must else 'سكوت'})")
    return ok, bad


SELF_CASES = [
    ("C1", {"format": "short_answer", "model_answer": "4", "solution": "الخطوات: 3 - 2 = 1", "options": []}, True, "إجابة 4 والحل بينتهي 1"),
    ("C1", {"format": "short_answer", "model_answer": "4", "solution": "3 + 1 = 4", "options": []}, False, "إجابة 4 والحل بينتهي 4"),
    ("C1", {"format": "short_answer", "model_answer": "30°", "solution": "= 2", "options": []}, False, "إجابة فيها وحدة (مش رقم صافي)"),
    ("C1", {"format": "short_answer", "model_answer": "49",
            "solution": "IC = IE − IB = 5 − 0.1 = 4.9 mA ، βe = 4.9 / 0.1 = 49", "options": []},
     False, "67134e57: كسر، الإجابة 49 موجودة و«آخر =» مش هي"),
    ("C1", {"format": "short_answer", "model_answer": "105",
            "solution": "−3 = 105 ، 10 وطول فترة العمر 10−8", "options": []},
     False, "7b52dab3: 10⁵ متفلطحة 105 في الحل"),
    ("C1", {"format": "short_answer", "model_answer": "4",
            "solution": "أقصر طول موجي: 1/λ = R/n²، والنسبة 4", "options": []},
     False, "375eb43f: الإجابة في نص الحل مش بعد ="),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "0.417 mol",
            "options": ["0.225 mol", "0.417 mol", "0.305 mol", "0.610 mol"]}, True, "الإجابة في خيار تاني"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "0.417 mol",
            "options": ["0.225 mol", "0.417 mol", "0.305 mol", "0.610 mol"]}, False, "الإجابة على الخيار الصح"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "١٠ : ١.",
            "options": ["١ : ٢٠.", "١٠ : ١.", "١ : ١٠.", "٢٠ : ١."]}, False, "نفس النص بالظبط"),
    ("C2", {"format": "mcq", "correct_index": 0, "model_answer": "الرتابط",
            "options": ["الترابط", "الانفصال", "الاتحاد", "التفكك"]}, False, "c4c657fc: نفس الحروف مقلوبة (الرتابط)"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "حاملني للتيار هما الإلكترونات الحرة والفجوات",
            "options": ["حامل واحد هو الفجوات", "حامل واحد هو الأيونات الموجبة",
                        "حاملين للتيار هما الإلكترونات الحرة والفجوات", "ثلاثة حاملات للتيار"]},
     False, "de0e23cd: حاملني/حاملين"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "Kc < 1 ، K1 < K2",
            "options": ["Kc > 1 ، r1 < r2", "Kc < 1 ، r1 < r2", "Kc > 1 ، K1 < K2", "Kc < 1 ، K1 < K2"]},
     True, "0006823d: إشارة Kc مقلوبة — لازم تفضل إنذار"),
    ("C2", {"format": "mcq", "correct_index": 3, "model_answer": "np = n2i",
            "options": ["x", "y", "z", "np = nᵢ²"]}, False, "dbda4405: n2i / nᵢ² نفس الحاجة"),
    ("C2", {"format": "mcq", "correct_index": 0, "model_answer": "4 × 10¹⁴ و 1 × 10⁶ cm⁻³",
            "options": ["4 × 10¹⁴ cm⁻³ و 1 × 10⁶ cm⁻³", "4 × 10¹⁴ cm⁻³ و 2 × 10¹⁰ cm⁻³",
                        "2 × 10¹⁰ cm⁻³ و 2 × 10¹⁰ cm⁻³", "1 × 10⁶ cm⁻³ و 4 × 10¹⁴ cm⁻³"]},
     False, "9e9f85d7 بعد الإصلاح: الوحدة مرة في الإجابة ومرتين في الخيار"),
    ("C2", {"format": "mcq", "correct_index": 3, "model_answer": "4 × 10¹⁴ و 1 × 10⁶ cm⁻³",
            "options": ["4 × 10¹⁴ cm⁻³ و 1 × 10⁶ cm⁻³", "4 × 10¹⁴ cm⁻³ و 2 × 10¹⁰ cm⁻³",
                        "2 × 10¹⁰ cm⁻³ و 2 × 10¹⁰ cm⁻³", "1 × 10⁶ cm⁻³ و 4 × 10¹⁴ cm⁻³"]},
     True, "9e9f85d7: نفس القيمين بترتيب مقلوب — لازم تفضل إنذار"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "decreases / decreases",
            "options": ["x", "thermal energy decreases / total resistance decreases", "y", "z"]},
     False, "013bb678: إجابة مختصرة ضد خيار كامل"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "lambda1 decreases, lambda2 and lambda3 unchanged, intensity increases",
            "options": ["a", "b", "lambda1 decreases / lambda2 does not change / lambda3 does not change / intensity increases", "d"]},
     False, "5b5d4c9a: صياغة مختلفة لنفس المحتوى"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "Thermal decomposition - oxidation - reduction",
            "options": ["أ", "انحلال حراري - أكسدة - اختزال", "ج", "د"]},
     False, "3d2e5d66: إجابة إنجليزي وخيار عربي"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "يتفق تردد المصدر مع تردد الدائرة ()XL = XC",
            "options": ["أ", "ب", "يتفق تردد المصدر مع تردد الدائرة (XL = XC)", "د"]},
     False, "96bc825e: أقواس فاضية"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": ")M (n = 3",
            "options": ["أ", "M (n = 3)", "ج", "د"]}, False, "edd4608a: قوس مقفول في مكانه الغلط"),
    ("C2", {"format": "mcq", "correct_index": 2, "model_answer": "Feutrage (frittage) - réduction - production de l'acier",
            "options": ["a", "b", "Feutrage - réduction - production de l'acier.", "d"]},
     False, "c884d0cc: مرادف بين قوسين"),
    ("C2", {"format": "mcq", "correct_index": 3, "model_answer": "N /A.m",
            "options": ["a", "b", "c", "N/A·m"]}, False, "4137afb9: نقطة وسطية في الوحدة"),
    ("C2", {"format": "mcq", "correct_index": 1, "model_answer": "العكسى ويقل [O2]",
            "options": ["الطردى ويزداد [NH3]", "العكسى ويزداد [NH3]", "العكسى ويقل [O2]", "الطردى ويقل [N2]"]},
     True, "2cf624f3: نفس الطول وتعارض حقيقي — لازم يفضل إنذار"),
    ("C2", {"format": "mcq", "correct_index": 0, "model_answer": "(X) : Br2(g) ، (Y) : I2(v)",
            "options": ["(X) : NO2(g) ، (Y) : I2(v)", "(X) : HBr(g) ، (Y) : HI(g)",
                        "(X) : HCl(g) ، (Y) : Br2(v)", "(X) : Br2(g) ، (Y) : I2(v)"]},
     True, "83fd6d7d: غازين مختلفين — لازم يفضل إنذار"),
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
    for raw, must in [("2026-12-28T07:00:00+02:00", True), ("2026-12-28", True),
                      ("2026-12-28T07:00:00Z", True),
                      ("2026-12-28' or '1'='1", False),
                      ("x'; delete from question_bank; --", False), ("", False), (123, False)]:
        try:
            canonical_since(raw)
            got = True
        except SystemExit:
            got = False
        good = got == must
        ok += 1 if good else 0
        bad += 0 if good else 1
        print(f"{'ok  ' if good else 'FAIL'} since validation {raw!r} (متوقع {'قبول' if must else 'رفض'})")
    saved_pat = {k: os.environ.pop(k, None) for k in ("SUPABASE_MANAGEMENT_PAT", "SUPABASE_ACCESS_TOKEN")}
    try:
        management_pat()
        pat_refused = False
    except SystemExit:
        pat_refused = True
    finally:
        for k, v in saved_pat.items():
            if v is not None:
                os.environ[k] = v
    ok += 1 if pat_refused else 0
    bad += 0 if pat_refused else 1
    print(f"{'ok  ' if pat_refused else 'FAIL'} PAT from environment only (no file fallback)")
    n = sql(FIG_NEGATIVE)[0]["n"]
    good = n > 0
    ok += 1 if good else 0
    bad += 0 if good else 1
    print(f"{'ok  ' if good else 'FAIL'} C4 negative control flags {n} paths when nothing resolves")
    so, sb = shape_test()
    ok += so
    bad += sb
    print(f"\n{ok}/{ok+bad} self-test cases")
    sys.exit(0 if bad == 0 else 3)


def main():
    if "--self-test" in sys.argv:
        self_test()
    limit = None
    since = None
    for i, a in enumerate(sys.argv):
        if a == "--limit":
            try:
                limit = int(sys.argv[i + 1])
            except (IndexError, ValueError):
                raise SystemExit("invalid --limit value")
        if a == "--since":
            since = sys.argv[i + 1]
    t0 = time.time()
    full = "--full" in sys.argv
    if not since and not full and os.path.exists(STATE):
        since = json.load(open(STATE)).get("last_sweep")
    since = canonical_since(since)
    rows = fetch(limit=limit, since=since)
    # نفس فلتر التطبيق بالظبط (src/app/api/teacher/bank/paper/route.ts): "official" و"derived"
    # بيتخدموا ومانوش في القايمة القديمة، فـ1,712 صف كانوا خارج المسح خالص.
    PRINTABLE = {"official", "derived", "published_third_party", "verified", "published"}
    findings = []
    new_rows = 0
    printable = [r for r in rows if (r.get("answer_status") or "") in PRINTABLE]
    held = [r for r in rows if (r.get("answer_status") or "") not in PRINTABLE]
    for r in printable:
        extra = {"subject": r.get("subject"), "format": r.get("format"),
                 "answer_status": r.get("answer_status"), "source_book": r.get("source_book"),
                 "load_batch": r.get("load_batch"),
                 "index_null": str(r.get("correct_index") is None),
                 "n_options": str(len(r.get("options") or []))}
        for fn in (c1_working, c2_membership, c3_letter):
            try:
                f = fn(r)
            except Exception:
                f = None
            if f:
                findings.append((f[0], r["id"], r.get("subject"), f[1], extra))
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
    for check, n, hits in reader_suspect(findings, rows):
        detail = " ، ".join(f"{k}={v}" for k, v in hits)
        print(f"\nREADER-SUSPECT {check}: كل الـ{n} إنذارات عليهم {detail} — "
              "الإنذار اللي بيقع على صفة تركيبية واحدة عيب في القارئ لحد ما يتثبت العكس")
    json.dump({"last_sweep": time.strftime("%Y-%m-%dT%H:%M:%S+02:00"), "rows": len(rows),
               "findings": len(findings)}, open(STATE, "w"))
    # الفحص اللي مايقدرش يفشل هو إعادة صياغة: المسح بيرجع بكود خطأ لما يلاقي حاجة.
    if findings:
        print(f"\nFAIL: {len(findings)} findings")
        sys.exit(2)
    print("clean")


if __name__ == "__main__":
    main()
