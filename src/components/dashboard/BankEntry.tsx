"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, PlusCircle } from "lucide-react";
import { SectionCard } from "@/components/dashboard/TeacherUI";

interface Saved {
  inserted?: number;
  duplicates?: number;
  skipped?: number;
}

/**
 * إدخال سؤال واحد في البنك بإجابته.
 *
 * ده الطريق اللي بيطلّع المدرس من ورقة فاضية: بدل ما يقعد يستنى بنك مليان،
 * بيدخل سؤال بإجابة يعرفها. وبيقول بنفسه هل الإجابة رسمية من الوزارة ولا
 * مستخرجة، لأن الوسم على الورقة المطبوعة بيتبني على كلامه ده.
 */
export default function BankEntry({
  defaultSubject,
  onSaved,
}: {
  defaultSubject?: string;
  onSaved?: () => void;
}) {
  const [subject, setSubject] = useState(defaultSubject ?? "الفيزياء");
  const [level, setLevel] = useState("الثالث الثانوي");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [marks, setMarks] = useState(1);
  const [status, setStatus] = useState<"official" | "derived">("official");
  const [page, setPage] = useState<string>("");
  const [lesson, setLesson] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const response = await fetch("/api/teacher/bank/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          answer_status: status,
          source_page: page.trim() ? Number(page) : null,
          rows: [
            {
              question,
              answer,
              marks,
              level,
              lesson_key: lesson.trim() || null,
              topic: lesson.trim() || null,
              format: "short_answer",
              has_figure: false,
            },
          ],
        }),
      });
      const data = (await response.json()) as Saved & { error?: string };
      if (!response.ok || data.error) {
        setError(data.error ?? "مقدرناش نحفظ السؤال. جرّب تاني.");
        return;
      }
      setSaved(data);
      setQuestion("");
      setAnswer("");
      onSaved?.();
    } catch {
      setError("الشبكة قطعت والسؤال ما اتحفظش. جرّب تاني.");
    } finally {
      setSaving(false);
    }
  }

  const ready = question.trim().length >= 10 && answer.trim().length > 0 && level.trim().length >= 2;

  return (
    <SectionCard title="ضيف سؤال للبنك" subtitle="سؤال بإجابته ومصدرها — الوسم على الورقة بيتبني على اختيارك" icon={PlusCircle} tone="violet" bodyClassName="space-y-4 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">
          <span className="label">المادة</span>
          <input className="input w-full" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="label">الصف</span>
          <input className="input w-full" value={level} onChange={(e) => setLevel(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="label">الدرس (اختياري)</span>
          <input className="input w-full" value={lesson} onChange={(e) => setLesson(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="label">الدرجة</span>
          <input
            className="input w-full"
            type="number"
            min={0.5}
            max={50}
            step={0.5}
            value={marks}
            onChange={(e) => setMarks(Number(e.target.value) || 1)}
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="label">نص السؤال كما هو مطبوع</span>
        <textarea
          className="input w-full"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="اكتب السؤال بالحرف زي ما هو في الورقة"
        />
      </label>

      <label className="block text-sm">
        <span className="label">الإجابة</span>
        <textarea
          className="input w-full"
          rows={2}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
        />
      </label>

      <fieldset className="space-y-2 text-sm">
        <legend className="label">الإجابة دي إيه؟</legend>
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-card border border-line bg-surface-raised px-3.5 py-3">
          <input type="radio" className="mt-1 size-4 accent-[var(--primary)]" checked={status === "official"} onChange={() => setStatus("official")} />
          <span>
            إجابة رسمية من الوزارة
            <span className="block text-xs text-ink-muted">
              هتتطبع على ورقة الإجابة بوسم «إجابة رسمية».
            </span>
          </span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-card border border-line bg-surface-raised px-3.5 py-3">
          <input type="radio" className="mt-1 size-4 accent-[var(--primary)]" checked={status === "derived"} onChange={() => setStatus("derived")} />
          <span>
            إجابة مستخرجة أو محسوبة
            <span className="block text-xs text-ink-muted">
              هتتطبع بوسم «إجابة غير رسمية»، والورقة هتقول إنها مش إجابة وزارة.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="label">صفحة المصدر (اختياري)</span>
          <input
            className="input w-28"
            type="number"
            min={1}
            value={page}
            onChange={(e) => setPage(e.target.value)}
          />
        </label>
        <button type="button" onClick={save} disabled={!ready || saving} className="btn-primary px-5 py-2.5">
          {saving ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          احفظ السؤال في البنك
        </button>
      </div>

      {error && (
        <p role="alert" className="alert-error">
          <AlertCircle size={16} aria-hidden="true" />
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="alert-success">
          <CheckCircle2 size={16} aria-hidden="true" />
          اتحفظ {saved.inserted ?? 1} سؤال في البنك
          {(saved.duplicates ?? 0) > 0 ? " (وفيه نسخة مكررة اتشالت)" : ""}.
        </p>
      )}
    </SectionCard>
  );
}
