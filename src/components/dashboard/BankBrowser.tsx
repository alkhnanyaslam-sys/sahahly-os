"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { answerProvenance } from "@/lib/answer-provenance";
import { bidiText } from "@/lib/bidi";
import { SUBJECTS } from "@/config/subjects";
import { lessonLabel } from "@/lib/lesson-label";

interface Row {
  id: string;
  subject: string;
  stage: string | null;
  lesson_key: string | null;
  format: string;
  question: string;
  marks: number | null;
  answer_status: string;
  source: string | null;
  source_page: number | null;
  options_count: number;
  has_figure: boolean;
  figures_count: number;
  language: string | null;
  check_status: string | null;
  check_note: string | null;
  needs_figure?: boolean;
  cross_confirmed: boolean;
}



const FORMATS: { value: string; label: string }[] = [
  { value: "", label: "كل الأنواع" },
  { value: "mcq", label: "اختيار من متعدد" },
  { value: "short_answer", label: "إجابة قصيرة" },
  { value: "essay", label: "مقالي" },
  { value: "true_false", label: "صح وغلط" },
  { value: "fill_blank", label: "أكمل" },
];

/**
 * بنك الأسئلة — قراءة بس.
 *
 * المدرس بيشوف اللي في البنك وبيضيّق عليه بنفس فلاتر الورقة، ومفيش هنا
 * إدخال سؤال: المنصة هي اللي بتجيب، والمدرس بيختار.
 */
export default function BankBrowser() {
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [lessonKey, setLessonKey] = useState("");
  const [format, setFormat] = useState("");
  const [officialOnly, setOfficialOnly] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const PAGE_SIZE = 30;

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        subject,
        format,
        official_only: officialOnly ? "1" : "0",
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (lessonKey.trim()) params.set("lesson_key", lessonKey.trim());
      if (search.trim()) params.set("q", search.trim());
      const response = await fetch(`/api/teacher/bank/browse?${params.toString()}`);
      const payload = await response.json().catch(() => null);
      // رد قديم وصل بعد رد أحدث (كتابة سريعة في الفلاتر) ما يدهسش النتيجة.
      if (seq !== requestSeq.current) return;
      if (!response.ok) {
        setError(payload?.error ?? "مقدرناش نقرا البنك.");
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(payload.rows ?? []);
      setTotal(payload.total ?? 0);
    } catch {
      if (seq === requestSeq.current) setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [subject, lessonKey, format, officialOnly, search, page]);

  // تأخير بسيط: الكتابة في البحث/الدرس ما تبعتش طلب مع كل حرف.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 350);
    return () => window.clearTimeout(timer);
  }, [load]);

  function clearFilters() {
    setLessonKey("");
    setFormat("");
    setSearch("");
    setOfficialOnly(true);
    setPage(0);
  }

  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm">
            <span className="label">المادة</span>
            <select className="input w-full" value={subject} onChange={(e) => { setSubject(e.target.value); setPage(0); }}>
              {SUBJECTS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="label">الدرس (اختياري)</span>
            <input
              className="input w-full"
              value={lessonKey}
              onChange={(e) => { setLessonKey(e.target.value); setPage(0); }}
              placeholder="مفتاح الدرس زي ما هو في البنك"
            />
          </label>
          <label className="block text-sm">
            <span className="label">نوع السؤال</span>
            <select className="input w-full" value={format} onChange={(e) => { setFormat(e.target.value); setPage(0); }}>
              {FORMATS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-ink-soft lg:pt-6">
            <input
              type="checkbox"
              className="size-4 accent-sky-600"
              checked={officialOnly}
              onChange={(e) => { setOfficialOnly(e.target.checked); setPage(0); }}
            />
            إجابات من الوزارة بس
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">بحث في نص السؤال (اختياري)</span>
          <input
            className="input w-full"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="كلمة من السؤال"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary px-4 py-2" onClick={clearFilters} disabled={loading}>
            مسح الفلاتر
          </button>
          <button type="button" className="btn-primary px-4 py-2" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span className="mr-2">اعرض الأسئلة</span>
          </button>
          <span className="text-sm tabular-nums text-ink-muted">{total} سؤال في البنك بالفلتر ده</span>
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
      </section>

      <section className="card divide-y divide-line">
        {rows.length === 0 && loading && (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="skeleton h-11 w-full" />
            <div className="skeleton h-11 w-5/6" />
            <div className="skeleton h-11 w-2/3" />
            <span className="sr-only">بيحمّل الأسئلة…</span>
          </div>
        )}
        {rows.length === 0 && !loading && (
          <div className="empty-state m-4">
            <p className="max-w-md text-sm font-semibold leading-7">مفيش أسئلة بالفلتر ده. جرّب مادة تانية أو شيل فلتر الدرس.</p>
          </div>
        )}
        {rows.map((row) => {
          const provenance = answerProvenance({
            status: row.answer_status,
            source: row.source,
            sourcePage: row.source_page,
            checkStatus: row.check_status,
          });
          return (
            <article key={row.id} className="space-y-1 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span
                  className={
                    provenance.tone === "official"
                      ? "badge-success"
                      : provenance.tone === "published"
                        ? "badge-sky"
                        : provenance.tone === "question_official"
                          ? "badge-warning"
                          : "badge-danger"
                  }
                >
                  {provenance.badge}
                </span>
                <span>{row.format === "mcq" ? "اختيار من متعدد" : "إجابة قصيرة"}</span>
                <span>{row.marks ?? 1} درجة</span>
                {row.options_count > 0 && <span>{row.options_count} اختيارات</span>}
                {row.language === "en" && (
                  <span className="badge-quiet">إنجليزي</span>
                )}
                {row.cross_confirmed && (
                  <span className="badge-success">
                    متأكد من نسختين (عربي وإنجليزي)
                  </span>
                )}
                {row.check_status === "verified_key_defective" && (
                  <span className="badge-warning">
                    خلية المفتاح الرسمي كانت معطوبة — الإجابة متحققة من المادة
                  </span>
                )}
                {row.check_status === "verified_magnitude" && (
                  <span className="badge-warning">
                    المفتاح الرسمي بالمقدار بس
                  </span>
                )}
                {row.figures_count > 0 && (
                  <span className="badge-sky">
                    فيه شكل مقصوص ({row.figures_count})
                  </span>
                )}
                {row.language && row.language !== "ar" && (
                  <span className="badge-sky">
                    {row.language === "fr" ? "السؤال بالفرنساوي" : row.language === "en" ? "السؤال بالإنجليزي" : `لغة السؤال: ${row.language}`}
                  </span>
                )}
                {row.needs_figure && (
                  <span className="badge-warning">
                    مستني شكل — مش بيدخل ورقة
                  </span>
                )}
                {row.has_figure && row.figures_count === 0 && (
                  <span className="badge-danger">
                    محتاج شكل ومفيش شكل مرفوع
                  </span>
                )}
                {row.lesson_key && <span>{lessonLabel(row.lesson_key)}</span>}
              </div>
              <p className="leading-7">{bidiText(row.question)}</p>
              {/* ملاحظة الوزارة داخلية: بتفضل في قاعدة البيانات وبتتخفي عن المدرس، زي قرار المالك 08:50. */}
                            <p className="text-xs text-ink-muted">{provenance.note}</p>
            </article>
          );
        })}
      </section>

      {total > PAGE_SIZE ? (
        <nav className="flex items-center justify-between gap-3" aria-label="صفحات البنك">
          <button type="button" className="btn-secondary px-4 py-2" disabled={loading || page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
            السابق
          </button>
          <span className="text-sm text-slate-500">
            صفحة {page + 1} من {Math.max(1, Math.ceil(total / PAGE_SIZE))}
          </span>
          <button type="button" className="btn-secondary px-4 py-2" disabled={loading || (page + 1) * PAGE_SIZE >= total} onClick={() => setPage((value) => value + 1)}>
            التالي
          </button>
        </nav>
      ) : null}

      {/* إسناد نص التنزيل: شروط مشروع التنزيل بتطلب ذكر المصدر ولينك لـ tanzil.net
          في أي موقع أو تطبيق بيستخدم النص. مكان ظاهر للمدرس، مش تعليق في الكود. */}
      <p className="text-xs leading-6 text-ink-muted">
        فحص الاقتباسات القرآنية بيقارن بنص{" "}
        <a href="https://tanzil.net" target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
          مشروع التنزيل (tanzil.net)
        </a>
        ، الإصدار ١٫١، فبراير ٢٠٢١ — النص زي ما هو، من غير تغيير.
      </p>
    </div>
  );
}
