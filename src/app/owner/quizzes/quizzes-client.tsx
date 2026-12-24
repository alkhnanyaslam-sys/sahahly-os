"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Check, Copy, Eye, Loader2, Plus, Save, Search, Send, Trash2 } from "lucide-react";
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
  has_figure?: boolean | null;
  needs_figure?: boolean | null;
}

interface SavedOwnerQuiz {
  id: string;
  title: string;
  type: string;
  total_marks: number;
  owner_status: "draft" | "published" | null;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  question_count: number;
}

interface SavedOwnerQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[] | null;
  correct_index: number | null;
  points: number;
}

const PRINTABLE = ["official", "derived", "published_third_party"];

/**
 * منشئ اختبار المالك: بحث في البنك + اختيار + معاينة + حفظ مسودة
 * باسم المالك (assessments.owner_id) + نشر داخلي/أرشفة + تصدير.
 * اختبار المالك بلا مدرس وبلا مجموعة، فلا يظهر لأي مدرس أو طالب؛
 * والنشر اعتماد داخلي بشرط كل الأسئلة قابلة للخدمة أصلًا.
 */
export function QuizBuilder() {
  const [filters, setFilters] = useState({ q: "", subject: "", topic: "", level: "", format: "" });
  const [results, setResults] = useState<BankQuestion[] | null>(null);
  const [selected, setSelected] = useState<BankQuestion[]>([]);
  const [title, setTitle] = useState("");
  const [quizType, setQuizType] = useState<"homework" | "quiz" | "mock_exam">("quiz");
  const [points, setPoints] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedOwnerQuiz[] | null>(null);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ quiz: SavedOwnerQuiz; questions: SavedOwnerQuestion[] } | null>(null);

  const loadSaved = useCallback(async () => {
    try {
      const response = await fetch("/api/owner/quizzes?view=owner_quizzes", { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        quizzes?: SavedOwnerQuiz[];
      } | null;
      if (!response.ok) throw new Error(body?.error ?? "مقدرناش نقرا اختبارات المالك.");
      setSaved(body?.quizzes ?? []);
      setSavedError(null);
    } catch (err) {
      setSaved([]);
      setSavedError(err instanceof Error ? err.message : "حصل خطأ.");
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  async function saveDraft() {
    if (!title.trim()) {
      setError("اكتب عنوان الاختبار الأول عشان يتحفظ باسمك.");
      return;
    }
    setBusy("save");
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_owner",
          title: title.trim(),
          type: quizType,
          ids: selected.map((q) => q.id),
          pointsPerQuestion: points,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        questions?: number;
        warning?: string | null;
      } | null;
      if (!response.ok) throw new Error(body?.error ?? "الحفظ فشل.");
      setMessage(
        body?.warning ??
          `اتحفظت مسودة «${title.trim()}» باسم المالك (${formatNumber(body?.questions ?? 0)} سؤال). راجعها تحت وبعدين انشرها.`
      );
      await loadSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

  async function savedAction(action: "publish_owner" | "archive_owner" | "restore_owner", quiz: SavedOwnerQuiz) {
    const confirmText =
      action === "publish_owner"
        ? `نشر «${quiz.title}» كاختبار مالك معتمد؟ النشر داخلي ومش هيوصل لطلاب مدرس، وبيقف لو فيه سؤال حالته مش قابلة للخدمة.`
        : action === "archive_owner"
          ? `أرشفة «${quiz.title}»؟ ده حذف منطقي قابل للاسترجاع، ومفيش بيانات بتتمسح.`
          : `استرجاع «${quiz.title}» من الأرشيف؟`;
    if (!window.confirm(confirmText)) return;
    setBusy(`${action}:${quiz.id}`);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id: quiz.id }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "الإجراء فشل.");
      setMessage(
        action === "publish_owner"
          ? `اتنشر «${quiz.title}» كاختبار مالك معتمد.`
          : action === "archive_owner"
            ? `اتأرشف «${quiz.title}» (حذف منطقي).`
            : `رجع «${quiz.title}» من الأرشيف.`
      );
      await loadSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

  async function previewSaved(quiz: SavedOwnerQuiz) {
    setBusy(`preview:${quiz.id}`);
    setError(null);
    try {
      const response = await fetch(`/api/owner/quizzes?view=owner_quiz&id=${quiz.id}`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        quiz?: SavedOwnerQuiz;
        questions?: SavedOwnerQuestion[];
      } | null;
      if (!response.ok || !body?.quiz) throw new Error(body?.error ?? "المعاينة فشلت.");
      setPreview({ quiz: body.quiz, questions: body.questions ?? [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(null);
    }
  }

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
          اختر أسئلة من البنك، عاينها، وبعدين احفظها مسودة باسم المالك أو صدّرها CSV/JSON.
          اختبار المالك مش مرتبط بمدرس ولا مجموعة، فمش بيظهر لأي مدرس أو طالب.
          النشر اعتماد داخلي، وبيقف لو فيه سؤال حالته مش قابلة للخدمة أصلًا.
          أسئلة الصور/الأشكال ما بتتحفظش هنا من غير صورتها.
        </span>
      </div>
      {message ? <div className="alert alert-success" role="status">{message}</div> : null}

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
                      تنبيه: حالة الإجابة دي مش من الحالات المسموح بخدمتها للطالب، فالسؤال محجوز عن الخدمة حاليًا، ونشر اختبار فيه هيقف.
                    </p>
                  ) : null}
                  {question.has_figure || question.needs_figure ? (
                    <p className="mt-1 text-xs font-bold text-warning-700">
                      سؤال بصورة/شكل — الحفظ في اختبار المالك هيرفضه من غير صورته.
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
                فيهم {formatNumber(heldCount)} سؤال حالته مش مسموح بخدمتها للطالب — يتحفظ مسودة للمالك بس، والنشر هيقف.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-56">
              <span className="label">عنوان الاختبار</span>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اختبار فيزياء — الفصل الأول" />
            </label>
            <label className="block">
              <span className="label">النوع</span>
              <select className="input" value={quizType} onChange={(e) => setQuizType(e.target.value as typeof quizType)}>
                <option value="quiz">كويز</option>
                <option value="homework">واجب</option>
                <option value="mock_exam">امتحان تجريبي</option>
              </select>
            </label>
            <label className="block w-28">
              <span className="label">درجة السؤال</span>
              <input
                className="input"
                type="number"
                min={0.25}
                max={100}
                step={0.25}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value) || 1)}
              />
            </label>
          </div>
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
                        {index === question.correct_index ? <Check size={14} className="ms-1 inline text-brand-teal" aria-label="الإجابة الصحيحة" /> : null}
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
          <button type="button" className="btn btn-primary" disabled={selected.length === 0 || busy !== null} onClick={saveDraft}>
            {busy === "save" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
            حفظ مسودة باسم المالك
          </button>
          <button type="button" className="btn btn-secondary" disabled={selected.length === 0 || busy !== null} onClick={() => exportSelected("csv")}>
            {busy === "csv" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            تصدير CSV
          </button>
          <button type="button" className="btn btn-secondary" disabled={selected.length === 0 || busy !== null} onClick={() => exportSelected("json")}>
            {busy === "json" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            تصدير JSON
          </button>
        </div>
      </section>

      <section className="card space-y-3 p-4" aria-label="اختبارات المالك المحفوظة">
        <h2 className="font-extrabold text-ink">اختباراتي المحفوظة باسم المالك</h2>
        {savedError ? <div className="alert alert-warning" role="alert">{savedError}</div> : null}
        {saved === null ? (
          <p className="text-sm text-ink-muted">بنقرأ اختباراتك…</p>
        ) : saved.length === 0 && !savedError ? (
          <p className="text-sm text-ink-muted">لسه مفيش اختبارات محفوظة باسمك. اختر أسئلة فوق واحفظ أول مسودة.</p>
        ) : (
          <ul className="space-y-3">
            {saved.map((quiz) => (
              <li key={quiz.id} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">{quiz.title}</p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {quiz.archived_at
                        ? "مؤرشف (حذف منطقي)"
                        : quiz.owner_status === "published"
                          ? "منشور كاختبار مالك معتمد"
                          : "مسودة"}{" "}
                      · {formatNumber(quiz.question_count)} سؤال · الدرجة الكلية {formatNumber(Number(quiz.total_marks ?? 0))}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => previewSaved(quiz)}>
                      {busy === `preview:${quiz.id}` ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                      معاينة
                    </button>
                    {!quiz.archived_at && quiz.owner_status !== "published" ? (
                      <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => savedAction("publish_owner", quiz)}>
                        {busy === `publish_owner:${quiz.id}` ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                        نشر
                      </button>
                    ) : null}
                    {quiz.archived_at ? (
                      <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => savedAction("restore_owner", quiz)}>
                        <ArchiveRestore size={15} aria-hidden="true" />
                        استرجاع
                      </button>
                    ) : (
                      <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => savedAction("archive_owner", quiz)}>
                        <Archive size={15} aria-hidden="true" />
                        أرشفة
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {preview ? (
          <div className="rounded-xl border border-line p-4" aria-label="معاينة اختبار محفوظ">
            <h3 className="font-extrabold text-ink">معاينة: {preview.quiz.title}</h3>
            <ol className="mt-2 list-decimal space-y-3 ps-5">
              {preview.questions.map((question) => (
                <li key={question.id} className="text-sm leading-7 text-ink">
                  {question.prompt}
                  <span className="text-xs text-ink-muted"> ({formatNumber(Number(question.points ?? 0))} درجة)</span>
                  {Array.isArray(question.options) && question.options.length > 0 ? (
                    <ul className="mt-1 grid gap-1 text-ink-soft sm:grid-cols-2">
                      {question.options.map((option, index) => (
                        <li key={index} className={index === question.correct_index ? "font-bold text-success-700" : ""}>
                          {formatNumber(index + 1)}. {option}
                          {index === question.correct_index ? <Check size={14} className="ms-1 inline text-brand-teal" aria-label="الإجابة الصحيحة" /> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </section>
    </div>
  );
}
