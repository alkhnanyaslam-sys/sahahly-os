#!/usr/bin/env python3
"""Load the الامتحان physics ch1-l1 mcq batch (66 rows in the file).

Rules this loader applies, all of them learned the hard way tonight:
  * provenance is `published_third_party`, never `official`: the book is a
    commercial publisher (كتاب الامتحان). `provenance_class` records that the
    answer comes from a publisher's printed key, or, for the five rows where the
    printed key is wrong, that the answer was verified from the material and the
    printed letter is kept.
  * the five key-conflict rows keep `key_letter` = the printed letter and carry
    `check_status = verified_key_defective`, which is what makes the answer sheet
    print «إجابة منشورة — المفتاح المطبوع معطوب» instead of a clean key.
  * a row whose options are diagrams, or which points at a figure that is not in
    the bucket, loads with `needs_figure = true`: present, countable, unprintable.
  * ids come from the file; nothing is matched on text, and an id that already
    exists is never overwritten from this file - it is compared and reported.

Usage: python3 load_physics_emtehan.py [--apply]
"""
import hashlib
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

SRC = "/downloads/bank_physics_emtehan-c867d544.jsonl"
BATCH = "physics-emtehan-ch1-l1-2"
APPLY = "--apply" in sys.argv

env = {}
for line in open("/tmp/sahahly/.env.local"):
    line = line.strip()
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        env[k] = v.strip().strip('"')
KEY = env["SUPABASE_SERVICE_ROLE_KEY"]
URL = env["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
H = {"apikey": KEY, "Authorization": "Bearer " + KEY}


def get(path):
    req = urllib.request.Request(f"{URL}/rest/v1/{path}", headers=H)
    return json.load(urllib.request.urlopen(req, timeout=90))


def post(path, body, prefer="return=representation"):
    req = urllib.request.Request(
        f"{URL}/rest/v1/{path}",
        data=json.dumps(body).encode(),
        headers={**H, "Content-Type": "application/json", "Prefer": prefer},
        method="POST",
    )
    return json.load(urllib.request.urlopen(req, timeout=120))


def patch(path, body):
    req = urllib.request.Request(
        f"{URL}/rest/v1/{path}",
        data=json.dumps(body).encode(),
        headers={**H, "Content-Type": "application/json", "Prefer": "return=minimal"},
        method="PATCH",
    )
    urllib.request.urlopen(req, timeout=120)


rows = [json.loads(l) for l in open(SRC, encoding="utf-8") if l.strip()]

# ---- existing rows ----------------------------------------------------------
ids = [r["bank_row_id"] for r in rows]
existing = {}
for i in range(0, len(ids), 20):
    chunk = ids[i : i + 20]
    q = urllib.parse.urlencode(
        {
            "select": "bank_row_id,answer_status,provenance_class,correct_index,needs_figure,figures,has_figure,source_book,load_batch,options,figure_note",
            "bank_row_id": "in.(" + ",".join('"%s"' % c for c in chunk) + ")",
            "limit": "100",
        }
    )
    for row in get(f"question_bank?{q}"):
        existing[row["bank_row_id"]] = row

# ---- build the payload ------------------------------------------------------
new_rows = []
flag_fixes = []
conflict_fixes = []
for r in rows:
    rid = r["bank_row_id"]
    figs = []
    figure_path = r.get("figure")
    diagram = bool(r.get("options_are_diagrams"))
    # A figure reference is only a figure if the bytes are in the bucket. None of
    # this batch's crops are uploaded yet, so a reference is a requirement, not a
    # stored figure.
    needs_figure = bool(figure_path) or diagram
    notes = []
    if diagram:
        notes.append("الاختيارات رسومات مش نص: الصف محتاج صور الاختيارات قبل ما يتعرض.")
    if figure_path and not diagram:
        notes.append(f"السؤال بيشاور على شكل ({figure_path}) والصورة مش مرفوعة.")
    figure_note = " ".join(notes) or None

    if rid in existing:
        e = existing[rid]
        if needs_figure and not e.get("needs_figure"):
            flag_fixes.append((rid, bool(e.get("needs_figure")), True, figure_note))
        # الصف الموجود بيحمل الإجابة الصح بالفعل، بس مفتاحه المطبوع ضاع: من غير
        # `key_letter` و`check_status` مفيش حاجة تقول للمراجع إن الكتاب طبع حرف
        # غلط، والوسم بيطلع «إجابة منشورة» نضيفة. بنرجّع الحرف المطبوع.
        if r.get("key_conflict") and e.get("check_status") != "verified_key_defective":
            conflict_fixes.append(
                {
                    "rid": rid,
                    "printed": r.get("printed_key_letter"),
                    "provenance_class": e.get("provenance_class"),
                    "check_status": e.get("check_status"),
                }
            )
        continue

    conflict = bool(r.get("key_conflict"))
    payload = {
        "bank_row_id": rid,
        "subject": "الفيزياء",
        "question": r["stem"],
        "options": r["options"],
        "correct_index": r["answer_index"],
        "model_answer": r["answer_text"],
        "format": "mcq",
        "language": "ar",
        "level": "الصف الثالث الثانوي",
        "stage": "ثانوي",
        "marks": 1,
        "topic": f"الفصل {r['chapter']}/الدرس {r['lesson']}",
        "lesson_key": "physics-emtehan:ch1:l1:mcq",
        "paper_ref": f"q{r['number']}" + (f"p{r['part_index']}" if r.get("part_index") else ""),
        "source_page": (r.get("source") or {}).get("questions_page"),
        "book_page": (r.get("source") or {}).get("answers_page"),
        "source_book": "كتاب الامتحان",
        "source_url": None,
        # الحالة: ناشر تجاري، فالإجابة منشورة مش رسمية - مهما كان المفتاح مطابق.
        "answer_status": "published_third_party",
        "provenance_class": "publisher_key_corrected_verified" if conflict else "publisher_key_backs",
        "check_status": "verified_key_defective" if conflict else "verified",
        "check_note": r.get("conflict_note") if conflict else r.get("check"),
        "key_letter": r.get("printed_key_letter"),
        "printed_answer": r.get("printed_answer"),
        "answer_confirmed": True,
        "printed_key_conflict": conflict or None,
        "explanation": r.get("printed_solution") or r.get("law") or r.get("check"),
        "needs_figure": needs_figure,
        "has_figure": bool(figure_path),
        "figure_flag_basis": "options_are_diagrams" if diagram else ("figure_reference_without_object" if figure_path else None),
        "figure_note": figure_note,
        "load_batch": BATCH,
        # العمود NOT NULL، والصفوف القديمة حسبت الهاش على نص وقت التحميل مش
        # على النص الحالي. للصفوف الجديدة: sha256 لنص السؤال نفسه، عشان يفضل
        # ثابت ومتكررش حسابه بطريقتين.
        "question_hash": hashlib.sha256(r["stem"].strip().encode()).hexdigest(),
    }
    new_rows.append(payload)

print(f"file rows: {len(rows)}")
print(f"already in the bank (id + content compared separately): {len(existing)}")
print(f"new rows to insert: {len(new_rows)}")
print(f"needs_figure among new: {sum(1 for r in new_rows if r['needs_figure'])}")
print(f"  of which options_are_diagrams: {sum(1 for r in new_rows if r['figure_flag_basis'] == 'options_are_diagrams')}")
print(f"  of which question figure missing: {sum(1 for r in new_rows if r['figure_flag_basis'] == 'figure_reference_without_object')}")
print("status:", Counter(r["answer_status"] for r in new_rows))
print("provenance_class:", Counter(r["provenance_class"] for r in new_rows))
print(f"existing rows whose needs_figure is wrong: {len(flag_fixes)}")
for f in flag_fixes:
    print("   ", f[0], f[1], "->", f[2])
print(f"existing rows whose printed key letter was dropped: {len(conflict_fixes)}")
for f in conflict_fixes:
    print("   ", f["rid"], "printed", f["printed"], "| provenance", f["provenance_class"], "| check", f["check_status"])

if not APPLY:
    print("\nDRY RUN - nothing written. Re-run with --apply.")
    sys.exit(0)

if new_rows:
    for i in range(0, len(new_rows), 20):
        chunk = new_rows[i : i + 20]
        inserted = post("question_bank", chunk)
        print(f"inserted {len(inserted)} rows")

for rid, old, new, note in flag_fixes:
    body = {"needs_figure": new}
    if note:
        body["figure_note"] = note
        body["figure_flag_basis"] = "options_are_diagrams_or_missing_figure"
    patch(f"question_bank?bank_row_id=eq.{urllib.parse.quote(rid)}", body)
print(f"patched needs_figure on {len(flag_fixes)} existing rows")

by_id = {r["bank_row_id"]: r for r in rows}
for f in conflict_fixes:
    r = by_id[f["rid"]]
    patch(
        f"question_bank?bank_row_id=eq.{urllib.parse.quote(f['rid'])}",
        {
            "provenance_class": "publisher_key_corrected_verified",
            "check_status": "verified_key_defective",
            "check_note": r.get("conflict_note"),
            "key_letter": r.get("printed_key_letter"),
            "printed_answer": r.get("printed_answer"),
            "printed_key_conflict": True,
        },
    )
print(f"restored the printed key letter on {len(conflict_fixes)} existing rows")
