"use client";

import { useMemo, useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ANSWER_STATUSES,
  ANSWER_STATUS_LABELS,
  FORMAT_LABELS,
  LANGUAGE_LABELS,
  LANGUAGES,
  PUBLISHABLE_STATUSES,
  QUESTION_FORMATS,
  validateQuestionInput,
  type QuestionInput,
} from "@/lib/owner-question-shared";
import { MathText } from "@/lib/latex";
import { Field, Tone } from "@/components/owner/ui";

export interface QuestionFormInitial extends QuestionInput {
  id?: string;
}

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

/**
 * محرر سؤال عربي بسيط + معاينة كطالب.
 * المعادلات كنص بين $...$ وتُرسم بـKaTeX في المعاينة (MathText).
 */
export function QuestionForm({
  initial,
  subjects,
  sourceBooks,
  figureUrls,
}: {
  initial: QuestionFormInitial;
  subjects: string[];
  sourceBooks: string[];
  figureUrls: string[];
}) {
  const router = useRouter();
  const isNew = !initial.id;
  const [form, setForm] = useState<QuestionInput>(() => ({
    ...initial,
    options:
      initial.format === "true_false"
        ? initial.options.length === 2
          ? initial.options
          : ["صح", "خطأ"]
        : [...initial.options, "", "", "", ""].slice(0, 4),
  }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [showAnswer, setShowAnswer] = useState(true);

  const errors = useMemo(() => validateQuestionInput(form), [form]);
  const publishable = (PUBLISHABLE_STATUSES as readonly string[]).includes(form.answerStatus);

  function set<K extends keyof QuestionInput>(key: K, value: QuestionInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setFormat(format: string) {
    setForm((prev) => ({
      ...prev,
      format,
      options:
        format === "true_false"
          ? ["صح", "خطأ"]
          : format === "mcq"
            ? [...prev.options, "", "", "", ""].slice(0, 4)
            : prev.options.filter(Boolean),
      correctIndex: format === "mcq" || format === "true_false" ? prev.correctIndex : null,
    }));
  }

  async function submit() {
    if (errors.length > 0) {
      setMessage({ kind: "error", text: errors[0] });
      return;
    }
    if (
      publishable &&
      !window.confirm(
        `حفظ السؤال منشورًا بحالة «${ANSWER_STATUS_LABELS[form.answerStatus]}»؟ سيظهر للطالب إن كان مصدره موثّقًا مسموحًا.`
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        isNew ? "/api/owner/questions" : `/api/owner/questions/${initial.id}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        id?: string;
        duplicateId?: string;
      };
      if (!response.ok) {
        throw new Error(
          payload.duplicateId
            ? `${payload.error} (المعرّف: ${payload.duplicateId})`
            : payload.error || "تعذّر الحفظ."
        );
      }
      setMessage({ kind: "success", text: isNew ? "أُضيف السؤال." : "حُفظ التعديل." });
      if (isNew && payload.id) router.push(`/owner/questions/${payload.id}`);
      else router.refresh();
    } catch (error) {
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "تعذّر الحفظ.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="nz-x-card nz-x-mb" aria-label="تحرير السؤال">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="المادة *">
            <input
              className="nz-x-input"
              list="owner-subjects"
              value={form.subject}
              onChange={(event) => set("subject", event.target.value)}
            />
            <datalist id="owner-subjects">
              {subjects.map((subject) => (
                <option key={subject} value={subject} />
              ))}
            </datalist>
          </Field>
          <Field label="الموضوع / الفصل *">
            <input
              className="nz-x-input"
              value={form.topic}
              onChange={(event) => set("topic", event.target.value)}
            />
          </Field>
          <Field label="النوع">
            <select
              className="nz-x-input"
              value={form.format}
              onChange={(event) => setFormat(event.target.value)}
            >
              {QUESTION_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {FORMAT_LABELS[format]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="اللغة">
            <select
              className="nz-x-input"
              value={form.language}
              onChange={(event) => set("language", event.target.value)}
            >
              {LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {LANGUAGE_LABELS[language]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="المستوى">
            <input
              className="nz-x-input"
              value={form.level}
              onChange={(event) => set("level", event.target.value)}
              placeholder="مثال: متوسط"
            />
          </Field>
          <Field label="المرحلة">
            <input
              className="nz-x-input"
              value={form.stage}
              onChange={(event) => set("stage", event.target.value)}
              placeholder="مثال: الثانوية العامة"
            />
          </Field>
        </div>

        <Field label="نص السؤال * (المعادلات بين $...$)">
          <textarea
            className="nz-x-input min-h-28"
            dir="auto"
            value={form.question}
            onChange={(event) => set("question", event.target.value)}
          />
        </Field>

        {form.format === "mcq" || form.format === "true_false" ? (
          <fieldset className="space-y-2">
            <legend className="nz-x-label">الاختيارات — علّم الصحيح *</legend>
            {form.options.map((option, index) => (
              <label key={index} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct-option"
                  checked={form.correctIndex === index}
                  onChange={() => set("correctIndex", index)}
                  aria-label={`الاختيار ${LETTERS[index]} هو الصحيح`}
                />
                <span className="w-6 font-extrabold nz-x-ink">{LETTERS[index]}</span>
                <input
                  className="nz-x-input flex-1"
                  dir="auto"
                  value={option}
                  onChange={(event) => {
                    const options = [...form.options];
                    options[index] = event.target.value;
                    set("options", options);
                  }}
                />
              </label>
            ))}
          </fieldset>
        ) : (
          <Field label="الإجابة النموذجية">
            <textarea
              className="nz-x-input min-h-24"
              dir="auto"
              value={form.modelAnswer}
              onChange={(event) => set("modelAnswer", event.target.value)}
            />
          </Field>
        )}

        {(form.format === "mcq" || form.format === "true_false") && (
          <Field label="إجابة نموذجية مكتوبة (اختياري)">
            <textarea
              className="nz-x-input min-h-16"
              dir="auto"
              value={form.modelAnswer}
              onChange={(event) => set("modelAnswer", event.target.value)}
            />
          </Field>
        )}

        <Field label="شرح الإجابة * للنشر">
          <textarea
            className="nz-x-input min-h-24"
            dir="auto"
            value={form.explanation}
            onChange={(event) => set("explanation", event.target.value)}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="مصدر الكتاب (source_book)">
            <input
              className="nz-x-input"
              list="owner-source-books"
              value={form.sourceBook}
              onChange={(event) => set("sourceBook", event.target.value)}
              placeholder="داخلي"
            />
            <datalist id="owner-source-books">
              {sourceBooks.map((book) => (
                <option key={book} value={book} />
              ))}
            </datalist>
          </Field>
          <Field label="حالة الإجابة / النشر">
            <select
              className="nz-x-input"
              value={form.answerStatus}
              onChange={(event) => set("answerStatus", event.target.value)}
            >
              {ANSWER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ANSWER_STATUS_LABELS[status]}
                  {status === "held" ? " (الافتراضي الآمن)" : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {form.answerStatus === "held" ? (
          <Field label="سبب الحجز *">
            <input
              className="nz-x-input"
              value={form.holdReason}
              onChange={(event) => set("holdReason", event.target.value)}
              placeholder="مثال: بانتظار مراجعة المفتاح"
            />
          </Field>
        ) : null}

        {publishable ? (
          <p className="nz-x-alert warning">
            النشر اختيار صريح: لن يُحفظ منشورًا إلا إن كان مصدره موثّقًا مسموحًا
            (وزاري/داخلي/مرخّص). المصدر التجاري غير الموثّق يفضل محجوزًا.
          </p>
        ) : null}

        {errors.length > 0 ? (
          <ul className="space-y-1 text-sm font-semibold nz-x-rose">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}
        {message ? (
          <p role="alert" className={message.kind === "success" ? "nz-x-alert success" : "nz-x-alert error"}>
            {message.text}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button type="button" className="nz-x-btn sm" disabled={busy} onClick={submit}>
            {busy ? <DemoIcon name="refresh" size={16} className="animate-spin" /> : <DemoIcon name="check" size={16} />}
            {isNew ? "إضافة السؤال" : "حفظ التعديل"}
          </button>
          <Link href="/owner/questions" className="nz-x-ghost">
            رجوع للقائمة
          </Link>
        </div>
      </section>

      <section className="nz-x-card h-fit space-y-4 p-5" aria-label="معاينة كطالب">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-extrabold nz-x-ink">
            <DemoIcon name="eye" size={18} /> معاينة كطالب
          </h2>
          <label className="flex items-center gap-2 text-sm font-semibold nz-x-muted">
            <input
              type="checkbox"
              checked={showAnswer}
              onChange={(event) => setShowAnswer(event.target.checked)}
            />
            إظهار الإجابة والشرح
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tone tone="brand">{form.subject || "بلا مادة"}</Tone>
          <Tone tone="quiet">{form.topic || "غير مصنّف"}</Tone>
          <Tone tone={publishable ? "success" : "warning"}>
            {ANSWER_STATUS_LABELS[form.answerStatus] ?? form.answerStatus}
          </Tone>
        </div>
        <div dir="auto" className="text-lg font-bold leading-9 nz-x-ink">
          <MathText text={form.question || "نص السؤال هيظهر هنا…"} />
        </div>
        {figureUrls.map((url) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={url}
            src={url}
            alt="شكل السؤال"
            loading="lazy"
            decoding="async"
            className="question-figure max-h-96 w-auto rounded-lg border nz-x-line"
          />
        ))}
        {(form.format === "mcq" || form.format === "true_false") && (
          <ol className="space-y-2">
            {form.options.map((option, index) => (
              <li
                key={index}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${
                  showAnswer && form.correctIndex === index
                    ? "nz-x-line-green nz-x-bg-green-soft font-bold nz-x-green"
                    : "nz-x-line nz-x-ink"
                }`}
              >
                <span className="font-extrabold">{LETTERS[index]}</span>
                <span dir="auto">
                  <MathText text={option || "—"} />
                </span>
              </li>
            ))}
          </ol>
        )}
        {showAnswer && form.modelAnswer.trim() ? (
          <div className="rounded-lg border nz-x-line nz-x-bg-surface p-3">
            <p className="text-sm font-extrabold nz-x-ink">الإجابة النموذجية</p>
            <div dir="auto" className="mt-1 leading-7 nz-x-soft">
              <MathText text={form.modelAnswer} />
            </div>
          </div>
        ) : null}
        {showAnswer && form.explanation.trim() ? (
          <div className="rounded-lg border nz-x-line-blue nz-x-bg-blue-soft p-3">
            <p className="text-sm font-extrabold nz-x-blue-d">الشرح</p>
            <div dir="auto" className="mt-1 leading-7 nz-x-soft">
              <MathText text={form.explanation} />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
