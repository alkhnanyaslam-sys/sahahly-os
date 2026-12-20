#!/usr/bin/env python3
"""يستخرج مفتاح كتاب Model Answers (Gem English) من طبقة النص، ويقيس إمكانية
ربطه بصفوف البنك.

ليه السكربت ده: الكتاب بيطبع الإجابة الصح بس، من غير نص السؤال. فأي ربط بين
صف في البنك وإجابة في الكتاب لازم يمشي على القسم ورقم السؤال، مش على نص
الإجابة: كلمات زي since و for و on بتتطبع كإجابة في أقسام كتير، ونص الإجابة
لوحده مش بيفرّق. القياس اللي تحت بيوضح كده بالعدد.

الاستخدام: python3 scripts/bench/gem-key-parse.py /tmp/gem.txt
(نص من pdftotext -layout على الكتاب. الملف نفسه مش في الريبو.)
"""
import json
import re
import sys
from collections import Counter

ITEM = re.compile(r"(\d{1,3})\.\s*([a-d])\)\s*([^\s].*?)(?=\s{2,}\d{1,3}\.\s*[a-d]\)|$)")
BOILER = (
    "Choose the correct", "Checkpoint", "General Exercises", "Reading Text",
    "Unit ", "Part (", "Main Book", "Model Answers", "ENGLISH", "Answers",
    "الجزء", "الصف", "الثانوى",
)


def parse(path):
    """بيرجّع [(section, number, letter, answer_text)]. بيلم الأسطر الملفوفة."""
    items, section = [], None
    for line in open(path, encoding="utf-8"):
        t = line.strip()
        if not t:
            continue
        if any(b in t for b in BOILER):
            section = t
            continue
        found = ITEM.findall(line)
        if found:
            for num, letter, text in found:
                items.append([section, int(num), letter, text.strip()])
            continue
        if items and not re.match(r"^\d", t):
            items[-1][3] = (items[-1][3] + " " + t).strip()
    return items


def norm(s):
    s = re.sub(r"[^A-Za-z0-9 ]", " ", str(s).lower())
    return re.sub(r"\s+", " ", s).strip()


if __name__ == "__main__":
    items = parse(sys.argv[1])
    print("printed answers:", len(items))
    print("sections:", len({i[0] for i in items}))
    print("letter spread:", Counter(i[2] for i in items).most_common())
    out = sys.argv[2] if len(sys.argv) > 2 else "/tmp/gem_key.json"
    json.dump([{"section": s, "n": n, "letter": l, "text": t} for s, n, l, t in items],
              open(out, "w"), ensure_ascii=False)
    print("wrote", out)
