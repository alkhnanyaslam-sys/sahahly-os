"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useState } from "react";
import { EmptyState, SectionCard } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

interface ParsedQuestion {
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type?: "mcq" | "essay";
  model_answer?: string | null;
}

interface SavedQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type?: "mcq" | "essay";
  model_answer?: string | null;
}

const PASTE_SAMPLE = `س: ما وحدة قياس شدة التيار الكهربي؟
أ) الفولت
ب) الأمبير *
ج) الأوم
د) الواط
موديل: الأمبير هو وحدة شدة التيار الكهربي.

س: المقاومة الكهربية بتقيس إيه؟
أ) فرق الجهد
ب) شدة التيار
ج) معارضة مرور التيار *
د) القدرة

مقالي: اشرح الفرق بين التيار والجهد مع مثال [5]
موديل: التيار مقدار الشحنة المارة في الثانية، والجهد فرق الطاقة لكل شحنة.`;

export default function QuestionsEditor({
  assessmentId,
  initialQuestions,
  initialPublishedAt = null,
  expectedQuestionCount = null,
}: {
  assessmentId: string;
  initialQuestions: SavedQuestion[];
  initialPublishedAt?: string | null;
  expectedQuestionCount?: number | null;
}) {
  const [format, setFormat] = useState<"paste" | "csv">("paste");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ParsedQuestion[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<"preview" | "save" | "publish" | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPublishedAt);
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
        status?: "draft" | "published";
        published_at?: string | null;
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

      if (data.published_at) setPublishedAt(data.published_at);
      setMessage(
        data.status === "published"
          ? `اتحفظ ${data.saved ?? 0} سؤال. التقييم منشور للطلاب بالفعل.`
          : `اتحفظ ${data.saved ?? 0} سؤال، والتقييم لسه مسودة وما وصلش للطلاب. اضغط «انشر للطلاب» لما تخلص.`
      );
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

  async function publish() {
    setBusy("publish");
    setMessage(null);
    setErrors([]);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/publish`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        published_at?: string | null;
        questions_count?: number;
        already_published?: boolean;
      };
      if (!response.ok) {
        setErrors([data.error ?? "مقدرناش ننشر التقييم. جرّب تاني."]);
        return;
      }
      setPublishedAt(data.published_at ?? new Date().toISOString());
      setMessage(
        data.already_published
          ? "التقييم منشور للطلاب بالفعل."
          : `اتنشر التقييم للطلاب ووصلهم إشعار على الشاشة (${data.questions_count ?? saved.length} سؤال).`
      );
    } catch {
      setErrors(["مفيش اتصال. جرّب تاني."]);
    } finally {
      setBusy(null);
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setErrors(["حجم الملف أكبر من 1 ميجابايت. قسّمه أو صغّره."]);
      return;
    }
    const content = await file.text();
    setText(content);
    setFormat("csv");
    setPreview(null);
    setErrors([]);
    setMessage(null);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="إدخال الأسئلة" subtitle="لصق مباشر أو ملف CSV، ومعاينة قبل الحفظ" icon="listChecks" tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="nz-seg-tabs overflow-x-auto" role="group" aria-label="طريقة إدخال الأسئلة">
          <button
            type="button"
            aria-pressed={format === "paste"}
            onClick={() => setFormat("paste")}
            className={format === "paste" ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
          >
            لصق الأسئلة
          </button>
          <button
            type="button"
            aria-pressed={format === "csv"}
            onClick={() => setFormat("csv")}
            className={format === "csv" ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
          >
            ملف CSV
          </button>
          <label className="nz-ghost-btn ms-auto cursor-pointer">
            اختار ملف
            <input type="file" accept=".csv,text/csv,text/plain" onChange={onFile} className="hidden" />
          </label>
        </div>

        <p className="mt-3 text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
          {format === "paste" ? (
            <>
              سطر «س:» بيبدأ سؤال اختياري، وكل خيار في سطر لوحده (أ) ب) ج) أو -) وحط <span className="font-bold">*</span> في
              آخر الخيار الصح. والسؤال المقالي سطر واحد: «مقالي: نص السؤال [5]» والرقم درجته، وانت اللي بتصححه. بعد أي سؤال اكتب «موديل: ...» لنموذج إجابته.
              سيب سطر فاضي بين كل سؤال والتاني.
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
          className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-3 w-full font-mono text-sm leading-7"
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void call("preview")}
            disabled={busy !== null}
            className="nz-ghost-btn px-4 py-2 text-sm"
          >
            {busy === "preview" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="eye" size={15} />}
            اعرض قبل الحفظ
          </button>
          <button
            type="button"
            onClick={() => void call("save")}
            disabled={busy !== null || preview === null || errors.length > 0}
            className="nz-btn nz-sm px-4 py-2 text-sm"
          >
            {busy === "save" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="save" size={15} />}
            احفظ الأسئلة
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[14px] border border-[light-dark(#e2e8f4,#263453)] p-3">
          <p className="min-w-0 flex-1 text-sm font-bold leading-7">
            {publishedAt
              ? "منشور للطلاب"
              : saved.length === 0
                ? "مسودة: لسه ما اتنشرش للطلاب — ضيف الأسئلة واحفظها الأول."
                : expectedQuestionCount && saved.length !== expectedQuestionCount
                  ? `مسودة: لسه ما اتنشرش للطلاب — المحفوظ ${saved.length} من ${expectedQuestionCount} سؤال.`
                  : "مسودة جاهزة: لسه ما اتنشرش للطلاب."}
          </p>
          {!publishedAt ? (
            <button
              type="button"
              onClick={() => void publish()}
              disabled={busy !== null || saved.length === 0 || Boolean(expectedQuestionCount && saved.length !== expectedQuestionCount)}
              className="nz-btn nz-sm px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "publish" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="send" size={15} />}
              انشر للطلاب
            </button>
          ) : null}
        </div>

        {message ? (
          <p role="status" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)] mt-3">
            <DemoIcon name="checkCircle" size={16} /> {message}
          </p>
        ) : null}
      </SectionCard>

      {errors.length > 0 ? (
        <section role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] flex-col p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-danger-700">
            <DemoIcon name="alert" size={16} /> مش هنحفظ غير لما كل الأسطر تبقى مفهومة
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-danger-700">
            {errors.slice(0, 20).map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {preview && preview.length > 0 ? (
        <SectionCard title={`معاينة: ${toArabicDigits(preview.length)} سؤال`} subtitle="لسه ما اتحفظوش — راجعهم وبعدين احفظ" icon="eye" tone="amber" bodyClassName="p-4 sm:p-5">
          <ol className="space-y-3">
            {preview.map((question, index) => (
              <li key={index} className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] p-3">
                <p className="text-sm font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {index + 1}. {question.prompt}
                </p>
                {question.question_type === "essay" ? (
                  <p className="mt-2 text-sm font-bold">سؤال مقالي — {question.points} درجة، تصحيحك انت</p>
                ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {question.options.map((option, optionIndex) => (
                    <li
                      key={optionIndex}
                      className={`flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 ${
                        optionIndex === question.correct_index
                          ? "bg-[light-dark(#e6f5ec,#0f2c1c)] font-extrabold text-[light-dark(#14663a,#7fe3ae)]"
                          : "text-[light-dark(#334155,#c3d2ea)]"
                      }`}
                    >
                      {optionIndex === question.correct_index ? <DemoIcon name="check" size={14} aria-hidden="true" /> : null}
                      {option}
                    </li>
                  ))}
                </ul>
                )}
                {question.model_answer ? <p className="mt-2 text-sm"><b>الموديل:</b> {question.model_answer}</p> : null}
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}

      <SectionCard title={`الأسئلة المحفوظة (${toArabicDigits(saved.length)})`} icon="listChecks" tone="teal">
        {saved.length === 0 ? (
          <EmptyState icon="listChecks" tone="teal" title="لسه مفيش أسئلة" body="الصق الأسئلة فوق، عاينها، وبعدين احفظها." />
        ) : (
          <ol className="space-y-2 p-4 sm:p-5">
            {saved.map((question) => (
              <li key={question.id} className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] p-3 text-sm">
                <p className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {question.position}. {question.prompt}
                </p>
                {question.question_type === "essay" ? (
                  <p className="mt-1.5 font-bold">سؤال مقالي — {question.points} درجة، تصحيحك انت</p>
                ) : (
                  <p className="mt-1.5 flex items-center gap-1.5 font-bold text-[light-dark(#14663a,#7fe3ae)]">
                    <DemoIcon name="check" size={14} aria-hidden="true" />
                    الصح: {question.correct_index === null ? "—" : question.options[question.correct_index] ?? "—"}
                  </p>
                )}
                {question.model_answer ? <p className="mt-1.5 text-sm"><b>الموديل:</b> {question.model_answer}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
    </div>
  );
}
