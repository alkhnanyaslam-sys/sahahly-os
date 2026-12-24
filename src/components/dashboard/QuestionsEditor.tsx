"use client";

import { useState } from "react";
import { AlertCircle, Check, CheckCircle2, Eye, ListChecks, Loader2, Save } from "lucide-react";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

interface ParsedQuestion {
  prompt: string;
  options: string[];
  correct_index: number;
  points: number;
}

interface SavedQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number;
  points: number;
}

const PASTE_SAMPLE = `س: ما وحدة قياس شدة التيار الكهربي؟
أ) الفولت
ب) الأمبير *
ج) الأوم
د) الواط

س: المقاومة الكهربية بتقيس إيه؟
أ) فرق الجهد
ب) شدة التيار
ج) معارضة مرور التيار *
د) القدرة`;

export default function QuestionsEditor({
  assessmentId,
  initialQuestions,
}: {
  assessmentId: string;
  initialQuestions: SavedQuestion[];
}) {
  const [format, setFormat] = useState<"paste" | "csv">("paste");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ParsedQuestion[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedQuestion[]>(initialQuestions);

  async function call(mode: "preview" | "save") {
    if (!text.trim()) {
      setErrors(["الصق الأسئلة الأول."]);
      return;
    }
    setBusy(mode);
    setMessage(null);
    setErrors([]);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, format, text }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        questions?: ParsedQuestion[];
        errors?: string[];
        error?: string;
        saved?: number;
      };

      if (!response.ok) {
        setErrors(data.errors ?? [data.error ?? "حصل خطأ. جرّب تاني."]);
        setPreview(null);
        return;
      }

      if (mode === "preview") {
        setPreview(data.questions ?? []);
        setErrors(data.errors ?? []);
        return;
      }

      setMessage(`اتحفظ ${data.saved ?? 0} سؤال.`);
      setPreview(null);
      setText("");
      const refreshed = await fetch(`/api/assessments/${assessmentId}/questions`).then((r) => r.json());
      setSaved((refreshed?.questions ?? []) as SavedQuestion[]);
    } catch {
      setErrors(["مفيش اتصال. جرّب تاني."]);
    } finally {
      setBusy(null);
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setText(content);
    setFormat("csv");
    setPreview(null);
    setErrors([]);
    setMessage(null);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="إدخال الأسئلة" subtitle="لصق مباشر أو ملف CSV، ومعاينة قبل الحفظ" icon={ListChecks} tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="tabs" role="group" aria-label="طريقة إدخال الأسئلة">
          <button
            type="button"
            aria-pressed={format === "paste"}
            onClick={() => setFormat("paste")}
            className={format === "paste" ? "tab border-[var(--primary)] font-bold text-[var(--primary-hover)]" : "tab"}
          >
            لصق الأسئلة
          </button>
          <button
            type="button"
            aria-pressed={format === "csv"}
            onClick={() => setFormat("csv")}
            className={format === "csv" ? "tab border-[var(--primary)] font-bold text-[var(--primary-hover)]" : "tab"}
          >
            ملف CSV
          </button>
          <label className="btn-secondary ms-auto cursor-pointer">
            اختار ملف
            <input type="file" accept=".csv,text/csv,text/plain" onChange={onFile} className="hidden" />
          </label>
        </div>

        <p className="mt-3 text-xs leading-6 text-ink-muted">
          {format === "paste" ? (
            <>
              سطر «س:» بيبدأ سؤال جديد، وكل خيار في سطر لوحده (أ) ب) ج) أو -). حط <span className="font-bold">*</span> في
              آخر الخيار الصح. سيب سطر فاضي بين كل سؤال والتاني.
            </>
          ) : (
            <>
              الأعمدة: السؤال، وبعده الخيارات، وبعدهم رقم الخيار الصح (1 للأول)، وأخيرًا الدرجة اختياري. سطر العناوين
              اختياري.
            </>
          )}
        </p>

        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPreview(null);
            setErrors([]);
            setMessage(null);
          }}
          dir={format === "csv" ? "ltr" : "rtl"}
          rows={14}
          placeholder={format === "paste" ? PASTE_SAMPLE : "question,option1,option2,option3,option4,correct,points"}
          className="input mt-3 w-full font-mono text-sm leading-7"
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void call("preview")}
            disabled={busy !== null}
            className="btn-secondary px-4 py-2 text-sm"
          >
            {busy === "preview" ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
            اعرض قبل الحفظ
          </button>
          <button
            type="button"
            onClick={() => void call("save")}
            disabled={busy !== null || preview === null || errors.length > 0}
            className="btn-primary px-4 py-2 text-sm"
          >
            {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            احفظ الأسئلة
          </button>
        </div>

        {message ? (
          <p role="status" className="alert-success mt-3">
            <CheckCircle2 size={16} /> {message}
          </p>
        ) : null}
      </SectionCard>

      {errors.length > 0 ? (
        <section role="alert" className="alert-error flex-col p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-danger-700">
            <AlertCircle size={16} /> مش هنحفظ غير لما كل الأسطر تبقى مفهومة
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-danger-700">
            {errors.slice(0, 20).map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {preview && preview.length > 0 ? (
        <SectionCard title={`معاينة: ${toArabicDigits(preview.length)} سؤال`} subtitle="لسه ما اتحفظوش — راجعهم وبعدين احفظ" icon={Eye} tone="amber" bodyClassName="p-4 sm:p-5">
          <ol className="space-y-3">
            {preview.map((question, index) => (
              <li key={index} className="rounded-control border border-line p-3">
                <p className="text-sm font-semibold text-ink">
                  {index + 1}. {question.prompt}
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {question.options.map((option, optionIndex) => (
                    <li
                      key={optionIndex}
                      className={`flex items-center gap-1.5 rounded-control px-2.5 py-1.5 ${
                        optionIndex === question.correct_index
                          ? "bg-[var(--success-soft)] font-extrabold text-[var(--success)]"
                          : "text-ink-soft"
                      }`}
                    >
                      {optionIndex === question.correct_index ? <Check size={14} aria-hidden="true" /> : null}
                      {option}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}

      <SectionCard title={`الأسئلة المحفوظة (${toArabicDigits(saved.length)})`} icon={ListChecks} tone="teal">
        {saved.length === 0 ? (
          <EmptyState icon={ListChecks} tone="teal" title="لسه مفيش أسئلة" body="الصق الأسئلة فوق، عاينها، وبعدين احفظها." />
        ) : (
          <ol className="space-y-2 p-4 sm:p-5">
            {saved.map((question) => (
              <li key={question.id} className="rounded-control border border-line p-3 text-sm">
                <p className="font-semibold text-ink">
                  {question.position}. {question.prompt}
                </p>
                <p className="mt-1.5 flex items-center gap-1.5 font-bold text-[var(--success)]">
                  <Check size={14} aria-hidden="true" />
                  الصح: {question.options[question.correct_index] ?? "—"}
                </p>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
    </div>
  );
}
