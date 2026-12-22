"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { formatNumber } from "@/lib/utils";

export function CopyAssessmentButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const ok = window.confirm(
      `نسخ «${title}» بأسئلته الإلكترونية؟ النسخة هتظهر عند نفس المدرس، والأصلي مش هيتلمس، والنسخة من غير موعد نهائي.`
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "copy", id }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        copied_questions?: number;
        warning?: string | null;
      } | null;
      if (!response.ok) throw new Error(body?.error ?? "مقدرناش نعمل النسخة.");
      setMessage(
        body?.warning ??
          `اتعملت النسخة بنجاح (${formatNumber(body?.copied_questions ?? 0)} سؤال إلكتروني).`
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className="btn btn-secondary" onClick={run} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        نسخ التقييم
      </button>
      {message ? <span role="status" className="text-xs font-bold text-success-700">{message}</span> : null}
      {error ? <span role="alert" className="text-xs font-bold text-danger-700">{error}</span> : null}
    </span>
  );
}

interface BankQuestion {
  id: string;
  subject: string | null;
  topic: string | null;
  level: string | null;
  format: string | null;
  question: string;
  options: string[] | null;
  correct_index: number | null;
  explanation: string | null;
  answer_status: string | null;
  source_book: string | null;
}

const PRINTABLE = ["official", "derived", "published_third_party"];

/**
 * منشئ اختبار المالك: بحث في البنك + اختيار + معاينة + تصدير.
 * الحفظ كتقييم باسم المالك غير ممكن (teacher_id إلزامي في السكيما)،
 * فالناتج ملف CSV/JSON جاهز، أو نسخ تقييم موجود من تبويب التقييمات.
 */
export function QuizBuilder() {
  const [filters, setFilters] = useState({ q: "", subject: "", topic: "", level: "", format: "" });
  const [results, setResults] = useState<BankQuestion[] | null>(null);
  const [selected, setSelected] = useState<BankQuestion[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    setBusy("search");
    setError(null);
    try {
      const params = new URLSearchParams({ view: "bank" });
      for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
      const response = await fetch(`/api/owner/quizzes?${params.toString()}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { error?: string; questions?: BankQuestion[] } | null;
      if (!response.ok) throw new Error(body?.error ?? "البحث فشل.");
      setResults(body?.questions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

  async function exportSelected(format: "csv" | "json") {
    setBusy(format);
    setError(null);
    try {
      const response = await fetch("/api/owner/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_builder",
          ids: selected.map((q) => q.id),
          format,
          title: title.trim() || undefined,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "التصدير فشل.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = format === "csv" ? "owner-quiz.csv" : "owner-quiz.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

  const selectedIds = new Set(selected.map((q) => q.id));
  const heldCount = selected.filter((q) => !PRINTABLE.includes(q.answer_status ?? "")).length;

  return (
    <div className="space-y-4">
      <div className="alert alert-info" role="note">
        <span>
          الحفظ كتقييم باسم المالك مش متاح في السكيما الحالية لأن <bdi>assessments.teacher_id</bdi> إلزامي ومرتبط بمدرس.
          المنشئ هنا بيختار أسئلة من البنك ويصدّرها CSV/JSON، وتقدر تنسخ أي تقييم موجود من تبويب «تقييمات المدرسين».
        </span>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="label">بحث في نص السؤال</span>
          <input className="input" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="كلمة من السؤال" />
        </label>
        <label className="block">
          <span className="label">المادة</span>
          <input className="input" value={filters.subject} onChange={(e) => setFilters({ ...filters, subject: e.target.value })} placeholder="مثال: الفيزياء" />
        </label>
        <label className="block">
          <span className="label">الموضوع</span>
          <input className="input" value={filters.topic} onChange={(e) => setFilters({ ...filters, topic: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">النوع</span>
          <select className="input" value={filters.format} onChange={(e) => setFilters({ ...filters, format: e.target.value })}>
            <option value="">الكل</option>
            <option value="mcq">اختيار من متعدد</option>
            <option value="short_answer">إجابة قصيرة</option>
            <option value="long_answer">إجابة طويلة</option>
            <option value="essay">مقالي</option>
          </select>
        </label>
        <div className="flex items-end">
          <button type="button" className="btn btn-primary" onClick={search} disabled={busy !== null}>
            {busy === "search" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
            بحث في البنك
          </button>
        </div>
      </div>

      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}

      {results !== null ? (
        <section className="card p-4" aria-label="نتائج البحث في البنك">
          <h2 className="font-extrabold text-ink">نتائج البحث ({formatNumber(results.length)} — حد أقصى 30 في المرة)</h2>
          {results.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">مفيش أسئلة مطابقة. وسّع الفلاتر وجرّب تاني.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {results.map((question) => (
                <li key={question.id} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="max-w-3xl text-sm leading-7 text-ink">{question.question}</p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={selectedIds.has(question.id)}
                      onClick={() => setSelected([...selected, question])}
                    >
                      <Plus size={15} aria-hidden="true" />
                      {selectedIds.has(question.id) ? "مضاف" : "إضافة"}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {question.subject ?? "—"} · {question.topic ?? "بدون موضوع"} · {question.format ?? "—"} · حالة الإجابة: {question.answer_status ?? "—"}
                    {question.source_book ? ` · المصدر: ${question.source_book}` : ""}
                  </p>
                  {!PRINTABLE.includes(question.answer_status ?? "") ? (
                    <p className="mt-1 text-xs font-bold text-warning-700">
                      تنبيه: حالة الإجابة دي مش من الحالات المسموح بخدمتها للطالب، فالسؤال محجوز عن الخدمة حاليًا.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="card p-4" aria-label="معاينة الاختبار المختار">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-ink">الاختبار المختار ({formatNumber(selected.length)} سؤال)</h2>
            {heldCount > 0 ? (
              <p className="mt-1 text-xs font-bold text-warning-700">
                فيهم {formatNumber(heldCount)} سؤال حالته مش مسموح بخدمتها للطالب — التصدير للمالك بس، ومش نشر.
              </p>
            ) : null}
          </div>
          <label className="block min-w-56">
            <span className="label">عنوان الاختبار (لملف JSON)</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اختبار فيزياء — الفصل الأول" />
          </label>
        </div>
        {selected.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">لسه مفيش أسئلة مختارة. ابحث فوق وضيف.</p>
        ) : (
          <ol className="mt-3 list-decimal space-y-3 ps-5">
            {selected.map((question) => (
              <li key={question.id} className="text-sm leading-7 text-ink">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="max-w-3xl">{question.question}</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label="حذف السؤال من الاختيار"
                    onClick={() => setSelected(selected.filter((q) => q.id !== question.id))}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
                {Array.isArray(question.options) && question.options.length > 0 ? (
                  <ul className="mt-1 grid gap-1 text-ink-soft sm:grid-cols-2">
                    {question.options.map((option, index) => (
                      <li key={index} className={index === question.correct_index ? "font-bold text-success-700" : ""}>
                        {formatNumber(index + 1)}. {option}
                        {index === question.correct_index ? " ✓" : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {question.explanation ? <p className="mt-1 text-xs text-ink-muted">الشرح: {question.explanation}</p> : null}
              </li>
            ))}
          </ol>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={selected.length === 0 || busy !== null} onClick={() => exportSelected("csv")}>
            {busy === "csv" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            تصدير CSV
          </button>
          <button type="button" className="btn btn-secondary" disabled={selected.length === 0 || busy !== null} onClick={() => exportSelected("json")}>
            {busy === "json" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            تصدير JSON
          </button>
        </div>
      </section>
    </div>
  );
}
