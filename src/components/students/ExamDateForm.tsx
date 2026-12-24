"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Loader2, Trash2 } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";
import { subjectLabel } from "@/lib/utils";

interface ExamRow {
  subject: string;
  exam_on: string;
}

const MONTH_NAMES = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

/** يركّب YYYY-MM-DD من ثلاثة اختيارات، ويبدأ من تاريخ اليوم لو لسه فاضي. */
function joinDate(current: string, part: "day" | "month" | "year", value: string): string {
  const today = new Date();
  const fallback = [
    String(today.getFullYear()),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ];
  const parts = current ? current.split("-") : fallback;
  const index = part === "year" ? 0 : part === "month" ? 1 : 2;
  parts[index] = value || fallback[index]!;
  return parts.join("-");
}

export default function ExamDateForm({
  subjects,
  exams,
}: {
  subjects: string[];
  exams: ExamRow[];
}) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [examOn, setExamOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!subject.trim() || !examOn) {
      setError("اكتب اسم المادة وتاريخ الامتحان.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/student/exam-dates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: subject.trim(), exam_on: examOn }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "مقدرناش نحفظ.");
      setSubject("");
      setExamOn("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "مقدرناش نحفظ.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ExamRow) {
    setSaving(true);
    try {
      await fetch("/api/student/exam-dates", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: row.subject, exam_on: row.exam_on }),
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          list="camp-subjects"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="المادة"
          className="input sm:max-w-[12rem]"
        />
        <datalist id="camp-subjects">
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <fieldset className="flex items-center gap-1.5" aria-label="تاريخ الامتحان">
          <select
            aria-label="اليوم"
            className="input w-[4.6rem] px-2"
            value={examOn ? examOn.split("-")[2] ?? "" : ""}
            onChange={(e) => setExamOn(joinDate(examOn, "day", e.target.value))}
          >
            <option value="">يوم</option>
            {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
              <option key={d} value={d}>{toArabicDigits(Number(d))}</option>
            ))}
          </select>
          <select
            aria-label="الشهر"
            className="input w-[6.2rem] px-2"
            value={examOn ? examOn.split("-")[1] ?? "" : ""}
            onChange={(e) => setExamOn(joinDate(examOn, "month", e.target.value))}
          >
            <option value="">شهر</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>
            ))}
          </select>
          <select
            aria-label="السنة"
            className="input w-[5.6rem] px-2"
            value={examOn ? examOn.split("-")[0] ?? "" : ""}
            onChange={(e) => setExamOn(joinDate(examOn, "year", e.target.value))}
          >
            <option value="">سنة</option>
            {[0, 1, 2].map((offset) => {
              const y = String(new Date().getFullYear() + offset);
              return <option key={y} value={y}>{toArabicDigits(Number(y))}</option>;
            })}
          </select>
        </fieldset>
        <button type="button" onClick={() => void save()} disabled={saving} className="btn-primary px-5 py-2.5">
          {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CalendarPlus size={16} aria-hidden="true" />}
          احفظ الموعد
        </button>
      </div>

      {error ? (
        <p role="alert" className="alert-error mt-2 text-xs">
          {error}
        </p>
      ) : null}

      {exams.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {exams.map((row) => (
            <li
              key={`${subjectLabel(row.subject)}-${row.exam_on}`}
              className="badge bg-[var(--primary-soft)] text-[var(--primary-hover)] min-h-11 gap-1 pe-1 ps-3 tabular-nums"
            >
              {subjectLabel(row.subject)} · {row.exam_on}
              <button
                type="button"
                onClick={() => void remove(row)}
                aria-label={`حذف موعد ${subjectLabel(row.subject)}`}
                className="flex size-11 items-center justify-center rounded-full text-[var(--primary-hover)] hover:text-danger-700"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
