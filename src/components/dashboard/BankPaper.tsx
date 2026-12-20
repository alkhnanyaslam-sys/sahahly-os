"use client";

import { useState } from "react";
import { AlertCircle, FileText, Loader2, Printer } from "lucide-react";
import { PRINT_TOKENS } from "@/config/palette";
import {
  ANSWER_SHEET_PROVENANCE_LINE,
  answerProvenance,
  hasDerivedAnswers,
} from "@/lib/answer-provenance";

interface PaperQuestion {
  id: string;
  question: string;
  options: unknown;
  answer: string | null;
  marks: number;
  format: string;
  lesson_key: string | null;
  has_figure: boolean;
  answer_status: string;
  source: string | null;
  source_url: string | null;
  source_page: number | null;
}

interface PaperResponse {
  ok?: boolean;
  error?: string;
  questions?: PaperQuestion[];
  count?: number;
  total_marks?: number;
  shortfall?: { message: string; missingQuestions: number; missingMarks: number } | null;
}

const SUBJECTS = [
  "الفيزياء",
  "الكيمياء",
  "الأحياء",
  "اللغة العربية",
  "اللغة الإنجليزية",
  "الرياضيات",
  "الدراسات الاجتماعية",
  "التربية الدينية الإسلامية",
  "الفلسفة والمنطق",
  "علم النفس والاجتماع",
  "الاقتصاد",
];

/**
 * ورقة من بنك الأسئلة.
 *
 * الورقة بتتجمّع من البنك، مش بتتولّد. المدرس بيختار المادة والدرس والعدد
 * والدرجة، والبنك بيرد بأسئلة موجودة أو بيقول بالنص إنه مش كفاية.
 * ورقة الإجابة فيها وسم لكل إجابة: رسمية ولا مستخرجة.
 */
export default function BankPaper() {
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [lessonKey, setLessonKey] = useState("");
  const [count, setCount] = useState(10);
  const [totalMarks, setTotalMarks] = useState(10);
  const [allowFigures, setAllowFigures] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaperResponse | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);

  async function buildPaper() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/teacher/bank/paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          lesson_key: lessonKey.trim() ? lessonKey.trim() : null,
          count,
          total_marks: totalMarks,
          allow_figures: allowFigures,
        }),
      });
      const data = (await response.json()) as PaperResponse;
      if (!response.ok || data.error) {
        setError(data.error ?? "مقدرناش نبني الورقة. جرّب تاني.");
        setResult(null);
        return;
      }
      setResult(data);
      setShowAnswers(false);
    } catch {
      setError("الشبكة قطعت والورقة ما اتبنتش. جرّب تاني.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  const questions = result?.questions ?? [];
  const shortfall = result?.shortfall ?? null;
  const derived = hasDerivedAnswers(
    questions.map((question) => ({ answer_status: question.answer_status }))
  );

  return (
    <div className="space-y-6">
      <section className="card no-print space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">المادة</span>
            <select
              className="input w-full"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            >
              {SUBJECTS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">الدرس (اختياري)</span>
            <input
              className="input w-full"
              value={lessonKey}
              onChange={(event) => setLessonKey(event.target.value)}
              placeholder="مفاتيح الدروس زي ما هي في البنك"
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">عدد الأسئلة</span>
            <input
              className="input w-full"
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(event) => setCount(Number(event.target.value) || 1)}
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">الدرجة الكلية</span>
            <input
              className="input w-full"
              type="number"
              min={1}
              max={200}
              value={totalMarks}
              onChange={(event) => setTotalMarks(Number(event.target.value) || 1)}
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={allowFigures}
            onChange={(event) => setAllowFigures(event.target.checked)}
          />
          اسمح بالأسئلة اللي فيها شكل (الورقة هتطلع من غير رسم الشكل)
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={buildPaper}
            disabled={loading}
            className="btn-primary px-5 py-2.5"
          >
            {loading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
            ابنِ الورقة من البنك
          </button>

          {questions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowAnswers((value) => !value)}
                className="btn-secondary px-5 py-2.5"
              >
                {showAnswers ? "ورقة الأسئلة" : "ورقة الإجابة"}
              </button>
              <button type="button" onClick={() => window.print()} className="btn-secondary px-5 py-2.5">
                <Printer size={16} aria-hidden="true" />
                اطبع أو احفظ PDF
              </button>
            </>
          )}
        </div>

        {error && (
          <p className="flex items-center gap-2 text-sm" style={{ color: PRINT_TOKENS.danger }}>
            <AlertCircle size={16} aria-hidden="true" />
            {error}
          </p>
        )}
      </section>

      {shortfall && (
        <section className="card space-y-2 p-5 text-sm" style={{ color: PRINT_TOKENS.body }}>
          <p className="font-semibold">البنك مش كفاية للطلب ده</p>
          <p>{shortfall.message}</p>
          <p className="text-slate-500">
            مش بنكمّل الناقص بتوليد. الورقة اللي بتطلع ناقصة بتقول إنها ناقصة.
          </p>
        </section>
      )}

      {questions.length > 0 && !showAnswers && (
        <section className="print-sheet card space-y-5 p-6">
          <header className="border-b pb-3">
            <h2 className="text-lg font-bold">ورقة الأسئلة: {subject}</h2>
            <p className="text-sm text-slate-500">
              {questions.length} سؤال، {result?.total_marks ?? 0} درجة
            </p>
          </header>

          <ol className="space-y-4">
            {questions.map((question, index) => (
              <li key={question.id} className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium leading-7">
                    <span className="ml-2 text-slate-500">{index + 1})</span>
                    {question.question}
                  </p>
                  <span className="shrink-0 text-xs text-slate-500">({question.marks} درجة)</span>
                </div>
                {Array.isArray(question.options) && question.options.length > 0 && (
                  <ul className="grid gap-1 pr-6 text-sm text-slate-700 sm:grid-cols-2">
                    {(question.options as unknown[]).map((option, optionIndex) => (
                      <li key={optionIndex}>
                        {String.fromCharCode(0x0623 + optionIndex)}) {String(option)}
                      </li>
                    ))}
                  </ul>
                )}
                {question.has_figure && (
                  <p className="pr-6 text-xs" style={{ color: PRINT_TOKENS.muted }}>
                    السؤال ده فيه شكل، والشكل مش مطبوع في الورقة دي.
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {questions.length > 0 && showAnswers && (
        <section className="print-sheet card space-y-5 p-6">
          <header className="space-y-2 border-b pb-3">
            <h2 className="text-lg font-bold">ورقة الإجابة: {subject}</h2>
            <p className="text-sm leading-6" style={{ color: PRINT_TOKENS.body }}>
              {ANSWER_SHEET_PROVENANCE_LINE}
            </p>
            {derived && (
              <p className="text-sm font-semibold" style={{ color: PRINT_TOKENS.danger }}>
                في الورقة دي إجابات مش رسمية. الإجابات دي مش إجابة رسمية من الوزارة.
              </p>
            )}
          </header>

          <ol className="space-y-4">
            {questions.map((question, index) => {
              const provenance = answerProvenance({
                status: question.answer_status,
                sourcePage: question.source_page,
                source: question.source,
              });
              return (
                <li key={question.id} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">{index + 1})</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: provenance.official ? "#dcfce7" : "#fee2e2",
                        color: provenance.official ? "#166534" : PRINT_TOKENS.danger,
                      }}
                    >
                      {provenance.badge}
                    </span>
                  </div>
                  <p className="leading-7">{question.answer ?? "لا توجد إجابة محفوظة"}</p>
                  <p className="text-xs" style={{ color: PRINT_TOKENS.muted }}>
                    {provenance.note}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {result && questions.length === 0 && !error && (
        <section className="card space-y-3 p-5 text-sm" style={{ color: PRINT_TOKENS.body }}>
          <p>
            الورقة طلعت فاضية. البنك مفيهوش سؤال واحد في «{subject}» بإجابة موثوقة
            {lessonKey.trim() ? ` في الدرس «${lessonKey.trim()}»` : ""}. مبنطبعش ورقة
            من غير إجابات، ومبنكمّلش بتوليد.
          </p>
          <p className="text-slate-500">
            الطريق اللي بيطلّعك من الحالة دي إنك تضيف سؤال واحد بإجابته. أول سؤال
            في الدرس بيفتح الورقة، والوسم بيتحدد من كلامك: رسمية ولا مستخرجة.
          </p>
          <a href="/dashboard/bank-entry" className="btn-primary inline-block px-5 py-2.5">
            ابدأ بإضافة إجابة لسؤال واحد
          </a>
        </section>
      )}
    </div>
  );
}
