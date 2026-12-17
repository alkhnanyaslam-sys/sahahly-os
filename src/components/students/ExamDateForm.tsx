"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Loader2, Trash2 } from "lucide-react";

interface ExamRow {
  subject: string;
  exam_on: string;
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
      if (!res.ok) throw new Error(json?.error ?? "تعذر الحفظ.");
      setSubject("");
      setExamOn("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر الحفظ.");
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
        <input
          type="date"
          value={examOn}
          onChange={(e) => setExamOn(e.target.value)}
          className="input sm:max-w-[11rem]"
          aria-label="تاريخ الامتحان"
        />
        <button type="button" onClick={() => void save()} disabled={saving} className="btn-student px-5 py-2.5">
          {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CalendarPlus size={16} aria-hidden="true" />}
          احفظ الموعد
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger-700">
          {error}
        </p>
      ) : null}

      {exams.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {exams.map((row) => (
            <li
              key={`${row.subject}-${row.exam_on}`}
              className="flex items-center gap-2 rounded-pill border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-900"
            >
              {row.subject} · {row.exam_on}
              <button
                type="button"
                onClick={() => void remove(row)}
                aria-label={`حذف موعد ${row.subject}`}
                className="text-emerald-700 hover:text-danger-700"
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
