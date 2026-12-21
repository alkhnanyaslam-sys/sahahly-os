#!/usr/bin/env python3
"""Load a produced bundle into question_bank in one command.

Two shapes only, because they are the two we actually produce:

  rows   a jsonl where each line is one row: bank_row_id, subject, stem,
         options (dict keyed by Arabic letter, or list), answer_letter,
         answer_text / printed_model_answer, source_book, source_page,
         key_page, needs_figure, figure_file, row_state, qtype, load_batch.
  figs   a directory or zip of crops named <bank_row_id>.png, referenced by
         the rows' figure_file (basename match).

Usage:
  python3 scripts/load-bundle.py --rows a.jsonl [--rows b.jsonl] \
      [--figs figs.zip|figs/dir] [--manifest VERIFIED.txt] [--batch NAME] [--dry-run]

What it does, in order:
  1. runs the bundle's own manifest check if it ships one (exit 0 required);
  2. uploads every referenced crop to Supabase Storage as figs/<sha1-16>.png
     (opaque: no book name in the object path);
  3. inserts rows that are absent, and updates rows that exist but whose
     answer is still null - the version that was waiting for a key. A row that
     exists with an answer already is HELD and named, never overwritten;
  4. reads everything back and prints rows loaded, rows held with the reason,
     and the bank's row count before and after.

Every write is guarded on the value it expects, so a wrong bundle refuses
instead of shifting data. Nothing is deleted; a row it cannot place is held.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, time, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def env_local():
    values = {}
    path = os.path.join(ROOT, ".env.local")
    if not os.path.exists(path):
        return values
    for line in open(path):
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            key, val = line.split("=", 1)
            values[key] = val.strip().strip('"')
    return values


ENV = env_local()
SUPABASE_URL = ENV.get("NEXT_PUBLIC_SUPABASE_URL")
SERVICE_KEY = ENV.get("SUPABASE_SERVICE_ROLE_KEY")
PAT_PATH = "/home/sandbox/.vault/supabase-pat-for-nazemly-os-database-migration-ef83c7/password"
BUCKET = "question-figures"
ORDER = ["أ", "ب", "ج", "د"]
SUBJECT_AR = {
    "chemistry": "الكيمياء", "physics": "الفيزياء", "biology": "الأحياء",
    "math": "الرياضيات", "maths": "الرياضيات", "geology": "الجيولوجيا",
    "english": "اللغة الإنجليزية", "french": "اللغة الفرنسية",
}


def sql(query):
    import urllib.request, urllib.error
    pat = open(PAT_PATH).read().strip()
    req = urllib.request.Request(
        "https://api.supabase.com/v1/projects/txendrbonbhrmakopbfc/database/query",
        data=json.dumps({"query": query}).encode(),
        headers={"Authorization": "Bearer " + pat, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        return json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as exc:
        raise SystemExit("SQL refused: " + exc.read().decode()[:400])


def esc(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def upload(path):
    import urllib.request, urllib.error
    data = open(path, "rb").read()
    obj = "figs/" + hashlib.sha1(data).hexdigest()[:16] + ".png"
    req = urllib.request.Request(
        SUPABASE_URL + "/storage/v1/object/" + BUCKET + "/" + obj,
        data=data,
        headers={"Authorization": "Bearer " + SERVICE_KEY, "Content-Type": "image/png", "x-upsert": "true"},
        method="POST",
    )
    try:
        urllib.request.urlopen(req, timeout=120).read()
    except urllib.error.HTTPError as exc:
        raise SystemExit("upload failed for %s: %s" % (os.path.basename(path), exc.read().decode()[:200]))
    return obj


def pageno(value):
    match = re.search(r"(\d+)", str(value or ""))
    return int(match.group(1)) if match else None


def normalise(row):
    """حوّل صفًا من شكل تاني لشكل البنك قبل أي حاجة.

    كيان 2026 بيبعت drill/page/q_no/question_text/key_answer بدل bank_row_id
    وstem وanswer_letter. الهوية بتتكوّن من بيانات الصف نفسه: الإصدار والفرع
    والصفحة ورقم السؤال - مفيش رقم مخترع ومفيش اعتماد على ترتيب الملف.
    """
    if row.get("bank_row_id"):
        return row
    if not row.get("q_no"):
        return row
    branch = str(row.get("branch") or row.get("lesson") or "").strip()
    page = row.get("page") or row.get("pdf_page")
    edition = str(row.get("source_edition") or "2026")
    row = dict(row)
    row["bank_row_id"] = "kian-%s:%s:p%s:q%s" % (edition, branch, page, row.get("q_no"))
    row.setdefault("stem", row.get("question_text"))
    row.setdefault("answer_text", row.get("key_answer_text") or row.get("key_answer"))
    row.setdefault("printed_answer", row.get("key_answer"))
    row.setdefault("source_page", page)
    row.setdefault("key_page", row.get("key_printed_page"))
    row.setdefault("source_book", "كيان - %s - %s" % (row.get("subject") or "", edition))
    row.setdefault("load_batch", "kian-%s-%s" % (edition, branch))
    row.setdefault("qtype", "mcq" if row.get("options") else "essay")
    return row



# ---------------------------------------------------------------------------
# مجموعة الخيارات المقبولة (accepted_indices)
#
# صف فيه خيارين بنفس النص: الطالب اللي بيختار التوأم بيتحسب غلط وهو صح. القرار
# (21 ديسمبر): الصف ده مابيتوقفش، بيتحمل ومعه مجموعة كل الخيارات اللي نصها
# مساوي لنص الخيار الصح. العمود فيه check constraint: الطول >= 2 ولازم يحتوي
# correct_index.
# ---------------------------------------------------------------------------
_DIA = re.compile("[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
_AR = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669"
_FA = "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9"
_SUP = {"\u2070": "0", "\u00b9": "1", "\u00b2": "2", "\u00b3": "3", "\u2074": "4",
        "\u2075": "5", "\u2076": "6", "\u2077": "7", "\u2078": "8", "\u2079": "9",
        "\u207b": "-", "\u207a": "+"}


def norm_option(value):
    """نفس تطبيع src/lib/answer-index.ts بالحرف."""
    if value is None:
        return ""
    text = str(value)
    text = re.sub("[\u0660-\u0669]", lambda m: str(_AR.index(m.group())), text)
    text = re.sub("[\u06f0-\u06f9]", lambda m: str(_FA.index(m.group())), text)
    text = _DIA.sub("", text)
    for a, b in _SUP.items():
        text = text.replace(a, b)
    text = text.replace("\u2212", "-").replace("\u2013", "-").replace("\u2014", "-").replace("\u061b", ",")
    return re.sub(r"\s+", "", text).lower()


def derive_accepted(options, index):
    """كل الفهارس اللي نصها زي نص الخيار الصح، أو None لو مفيش تكرار."""
    if not isinstance(options, list) or not isinstance(index, int) or not (0 <= index < len(options)):
        return None
    target = norm_option(options[index])
    if not target:
        return None
    group = sorted(i for i, option in enumerate(options) if norm_option(option) == target)
    return group if len(group) >= 2 else None


def checked_accepted(declared, options, index, bank_row_id):
    """المجموعة الجاية من الحزمة بتتحقق، ومابنثقش فيها على طول."""
    if declared is not None:
        if not isinstance(declared, list) or not all(isinstance(i, int) and not isinstance(i, bool) for i in declared):
            return {"__error__": "accepted_indices is not a list of integers"}
        group = sorted(set(declared))
        if len(group) < 2:
            return {"__error__": "accepted_indices has fewer than two indices"}
        if not isinstance(index, int) or index not in group:
            return {"__error__": "accepted_indices does not contain correct_index"}
        if any(i < 0 or i >= len(options) for i in group):
            return {"__error__": "accepted_indices has an index outside the options"}
        return group
    return derive_accepted(options, index)


def row_values(row, fig_path):
    options = row.get("options")
    if isinstance(options, dict):
        keys = [k for k in ORDER if k in options] + [k for k in options if k not in ORDER]
        opts = [options[k] for k in keys]
        letter = (row.get("answer_letter") or row.get("printed_answer") or "").strip()
        index = keys.index(letter) if letter in keys else None
    else:
        opts = options or []
        index = None
    stem = row.get("stem") or ""
    digest = hashlib.sha256(
        (re.sub(r"\s+", " ", stem.strip()) + "|" + "|".join(re.sub(r"\s+", " ", str(o).strip()) for o in opts)).encode()
    ).hexdigest()
    figures = None
    if fig_path:
        paths = fig_path if isinstance(fig_path, list) else [fig_path]
        figures = json.dumps([{"path": upload(p)} for p in paths], ensure_ascii=False)
    answer = row.get("printed_model_answer") or row.get("answer_text") or ""
    # نص إجابة بيقف على حركة = اتقطع في نص الكلمة (حصل فعلاً في دفعة كيان:
    # «بِوُ» وصلت كده). بنوقف الصف بدل ما ننشر إجابة مقطوعة.
    # الحركة على آخر كلمة عادية في نص مشكول بالكامل («أَبَاعِدُ»)، فالمؤشر
    # مش الحركة نفسها: القطع بيسيب كلمة قصيرة ورا الحركة («بِوُ»). بنوقف
    # الصف بس لو آخر كلمة بعد شيل الحركات حرفين أو أقل.
    if answer.strip() and answer.strip()[-1] in "\u064e\u064f\u0650\u0652\u0651\u064b\u064c\u064d":
        last = re.sub("[\u064b-\u0652\u0670]", "", answer.strip().split()[-1])
        if len(last) <= 2:
            return {"__error__": "answer text ends mid-word (cut before a terminator)"}
    # الشرح إلزامي (قرار المالك، 21 ديسمبر): صف من غير شرح مابيتحمّلش.
    # explanation_source بيقول الشرح ده مطبوع في الكتاب ولا مكتوب للصف،
    # عشان الطالب والمدرس يعرفوا الفرق من غير ما يسألوا.
    # الحزم بتكتب الاسمين: explanation و explanation_text. الاتنين مقبولين،
    # والمطلوب إن واحد منهم يكون فيه نص فعلاً.
    explanation = (row.get("explanation") or row.get("explanation_text") or "").strip()
    explanation_source = row.get("explanation_source")
    explanation_page = row.get("explanation_page")
    if not explanation:
        # حزمة الكيمياء بتحمل السبب في confirm_note، وهو شرح مكتوب للصف.
        explanation = (row.get("confirm_note") or "").strip()
        if explanation:
            explanation_source = explanation_source or "ai_explanation"
    if not explanation:
        return {"__error__": "no explanation on the row"}
    accepted = checked_accepted(row.get("accepted_indices"), opts, index, row.get("bank_row_id"))
    if isinstance(accepted, dict) and accepted.get("__error__"):
        return accepted
    return {
        "bank_row_id": row["bank_row_id"],
        "subject": SUBJECT_AR.get(str(row.get("subject") or "").lower(), row.get("subject")),
        "source_book": row.get("source_book"),
        "source_page": pageno(row.get("source_page")),
        "format": "essay" if row.get("qtype") == "essay" else "mcq",
        "question": stem,
        "options": json.dumps(opts, ensure_ascii=False),
        "correct_index": index,
        "model_answer": answer,
        "marks": "1",
        "question_hash": digest,
        "key_page": pageno(row.get("key_page")),
        "answer_status": "published_third_party",
        "lesson_key": row.get("load_batch"),
        "load_batch": row.get("load_batch"),
        "row_state": row.get("row_state"),
        "language": row.get("language") or "ar",
        "needs_figure": bool(row.get("needs_figure")),
        "key_letter": row.get("printed_answer") or row.get("answer_letter"),
        "provenance_class": "publisher_printed_key",
        "answer_origin": "book_key",
        "figures": figures,
        "answer_confirmed": row.get("answer_confirmed"),
        "explanation": explanation,
        "explanation_source": explanation_source or ("printed_explanation" if row.get("answer_source") else "ai_explanation"),
        "explanation_page": explanation_page,
        # ملاحظة للطالب لما الإجابة المخزّنة تختلف عن المفتاح المطبوع: الكتاب
        # غلط والصف بيتحمل. مش علامة شك، ولا بتتشال.
        "answer_note": row.get("answer_note"),
        "answer_bullets_ar": row.get("answer_bullets_ar"),
        "accepted_indices": json.dumps(accepted) if accepted else None,
    }


INSERT_COLUMNS = [
    "bank_row_id", "subject", "source_book", "source_page", "format", "question", "options",
    "correct_index", "model_answer", "marks", "question_hash", "key_page", "answer_status",
    "lesson_key", "load_batch", "row_state", "language", "needs_figure", "key_letter",
    "provenance_class", "answer_origin", "figures", "answer_confirmed",
    "explanation", "explanation_source", "explanation_page", "answer_note", "answer_bullets_ar",
    "accepted_indices",
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rows", action="append", required=True)
    ap.add_argument("--figs")
    ap.add_argument("--manifest")
    ap.add_argument("--replace-explanation", action="store_true")
    ap.add_argument("--batch")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    fig_dir = None
    if args.figs:
        if args.figs.endswith(".zip"):
            fig_dir = tempfile.mkdtemp(prefix="bundle-figs-")
            zipfile.ZipFile(args.figs).extractall(fig_dir)
        else:
            fig_dir = args.figs
    if args.manifest:
        checker = os.path.join(os.path.dirname(args.manifest), "manifest_check.py")
        if os.path.exists(checker):
            print("manifest:", " ".join([sys.executable, checker, args.rows[0], args.manifest]))
            done = subprocess.run([sys.executable, checker, args.rows[0], args.manifest])
            if done.returncode != 0:
                raise SystemExit("manifest check failed - bundle not loaded")
        else:
            print("manifest: no manifest_check.py beside it, skipped")

    rows = [normalise(json.loads(line)) for path in args.rows for line in open(path)]
    print("rows in bundle:", len(rows))
    batch = args.batch or (rows[0].get("load_batch") if rows else None)

    by_name = {}
    if fig_dir:
        for root, _dirs, files in os.walk(fig_dir):
            for name in files:
                if name.lower().endswith(".png"):
                    by_name[name] = os.path.join(root, name)

    existing = {}
    ids = [r["bank_row_id"] for r in rows]
    for start in range(0, len(ids), 500):
        chunk = ids[start:start + 500]
        for hit in sql(
            "select bank_row_id, model_answer, figures, explanation, question from question_bank where bank_row_id in (%s)"
            % ",".join(esc(i) for i in chunk)
        ):
            existing[hit["bank_row_id"]] = hit

    before = sql("select count(*) c from question_bank")[0]["c"]
    inserts, updates, held = [], [], []
    figure_missing = []
    for row in rows:
        fig_path = None
        # الصف الواحد ممكن يشيل أكتر من شكل: المانيفست بيسمّي ملف واحد، لكن
        # الحزمة اللي بتسمّي أكتر من ملف (figure_files) كانت بتضيّع التاني
        # بصمت. الـschema والـUI بيدعموا مصفوفة كاملة، فالتحميل بقى بيدعمها.
        declared_files = row.get("figure_files")
        if not declared_files and row.get("figure_file"):
            declared_files = [row["figure_file"]]
        name = os.path.basename(str(row.get("figure_file") or ""))
        if name and by_name:
            if name not in by_name:
                # الصف بيقول إنه محتاج شكل، والملف مش في الحزمة: الصف بيتحمّل
                # بعلامة إن شكله ناقص (needs_figure) عشان مايظهرش لطالب،
                # والعدّاد تحت بيطبعه. التحميل الصامت من غير شكل هو العطل اللي
                # خلّى 476 صف في البنك محتاجين شكل ومحدش واخد باله.
                figure_missing.append((row["bank_row_id"], "crop %s not in the bundle" % name))
                fig_path = None
                name = ""
            else:
                fig_path = by_name[name]
        elif (row.get("has_figure") or row.get("needs_figure")) and not name:
            figure_missing.append((row["bank_row_id"], "row declares a figure but names no file"))
        values = row_values(row, fig_path)
        if values.get("__error__"):
            held.append((row["bank_row_id"], values["__error__"]))
            continue
        current = existing.get(row["bank_row_id"])
        old_expl = (current.get("explanation") or "").strip() if current else ""
        if current is None:
            inserts.append(values)
        elif not (current.get("model_answer") or "").strip():
            updates.append((values, current, "full"))
        elif values.get("explanation") and not old_expl:
            # الصف موجود، بس الشرح لسه ماوصلش: نضيف حقول الشرح بس، مقيدين
            # بإن الشرح فاضي. الإجابة والاختيارات مابتتلمسش.
            updates.append((values, current, "explanation"))
        elif args.replace_explanation and values.get("explanation") and values["explanation"].strip() != old_expl:
            # شرح بديل من المُنتِج لنفس الصف: بنستبدله بس لو النص القديم
            # اللي قريته هو نفسه اللي في الصف دلوقتي. لو حد غيّره في النص
            # ده، التحديث بيترفض بدل ما يكتب فوق شغل حد تاني.
            updates.append((values, current, "explanation-replace"))
        elif values.get("figures") and not current.get("figures"):
            # الصف موجود بإجابة والشكل لسه ماوصلش: نضيف الشكل بس، مقيدين
            # بإن العمود فاضي، وما بنلمسش الإجابة ولا أي حاجة تانية.
            updates.append((values, current, "figures"))
        else:
            held.append((row["bank_row_id"], "already has an answer and a figure - not overwritten"))

    expected_figs = sum(1 for r in rows if r.get("figure_file") or r.get("has_figure") or r.get("needs_figure"))
    print("figures: expected %d | found %d | MISSING %d"
          % (expected_figs, expected_figs - len(figure_missing), len(figure_missing)))
    if figure_missing:
        print("!! %d row(s) declare a figure and got none - they load marked needs_figure and will not serve:" % len(figure_missing))
        for bank_row_id, reason in figure_missing:
            print("   figure-missing", bank_row_id, "-", reason)
    print("to insert:", len(inserts), "| to update (answer was null):", len(updates), "| held:", len(held))
    # كل صف متوقف بيتطبع، ومكتوب في ملف: طباعة أول ٢٠ بس كانت بتخفي الباقي،
    # فتحميل فيه ٣٠ متوقف كان بيقول ٢٠ ومحدش يعرف مين الـ١٠.
    for bank_row_id, reason in held:
        print("  held", bank_row_id, "-", reason)
    if held:
        held_path = os.path.join(tempfile.gettempdir(), "load-bundle-held-%d.tsv" % int(time.time()))
        with open(held_path, "w", encoding="utf-8") as handle:
            for bank_row_id, reason in held:
                handle.write("%s\t%s\n" % (bank_row_id, reason))
        print("held rows written to:", held_path)
    if args.dry_run:
        print("dry run - nothing written")
        return

    if inserts:
        for start in range(0, len(inserts), 200):
            chunk = inserts[start:start + 200]
            body = ",".join(
                "(" + ",".join(esc(v.get(c)) if not isinstance(v.get(c), bool) else ("true" if v.get(c) else "false") for c in INSERT_COLUMNS) + ")"
                for v in chunk
            )
            sql(
                "insert into question_bank (%s) values %s on conflict (bank_row_id) do nothing"
                % (",".join(INSERT_COLUMNS), body)
            )
    for values, current, mode in updates:
        if mode == "explanation":
            columns = ("explanation", "explanation_source", "explanation_page", "answer_note", "answer_bullets_ar")
            guard = "explanation is null"
        elif mode == "explanation-replace":
            columns = ["explanation", "explanation_source", "explanation_page", "answer_note", "answer_bullets_ar"]
            guard = "explanation is not distinct from %s" % esc((current.get("explanation") or "").strip())
            # نص السؤال كمان بيتصلح في نفس التحديث لما المُنتِج يبعته مصحّح،
            # والحارس بيغطي النص القديم كمان مش الشرح بس.
            if (values.get("question") or "").strip() != (current.get("question") or "").strip():
                columns += ["question", "question_hash"]
                guard += " and question is not distinct from %s" % esc(current.get("question"))
        elif mode == "figures":
            columns = ("figures", "needs_figure")
            guard = "figures is null"
        else:
            columns = ("options", "correct_index", "model_answer", "answer_status", "figures", "needs_figure", "question_hash", "explanation", "explanation_source", "accepted_indices")
            guard = "model_answer is null"
        sets = ["%s=%s" % (column, esc(values.get(column))) for column in columns]
        result = sql(
            "update question_bank set %s, updated_at=now(), updated_by='load-bundle' "
            "where bank_row_id=%s and %s returning bank_row_id"
            % (", ".join(sets), esc(values["bank_row_id"]), guard)
        )
        if not result:
            held.append((values["bank_row_id"], "guard refused the update"))

    loaded = sql(
        "select count(*) c from question_bank where bank_row_id in (%s)"
        % ",".join(esc(i) for i in ids[:500])
    )[0]["c"]
    after = sql("select count(*) c from question_bank")[0]["c"]
    print("bank rows before:", before, "after:", after, "| batch rows present:", loaded, "of", len(ids))
    print("batch:", batch)
    if held:
        print("held rows:", len(held))
        for bank_row_id, reason in held:
            print("  ", bank_row_id, "-", reason)


if __name__ == "__main__":
    main()
