"use client";

import { useCallback, useEffect, useState } from "react";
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
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        subject,
        format,
        official_only: officialOnly ? "1" : "0",
      });
      if (lessonKey.trim()) params.set("lesson_key", lessonKey.trim());
      const response = await fetch(`/api/teacher/bank/browse?${params.toString()}`);
      const payload = await response.json();
      if (!response.ok) {
        setError(payload?.error ?? "مقدرناش نقرا البنك.");
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(payload.rows ?? []);
      setTotal(payload.total ?? 0);
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setLoading(false);
    }
  }, [subject, lessonKey, format, officialOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">المادة</span>
            <select className="input w-full" value={subject} onChange={(e) => setSubject(e.target.value)}>
              {SUBJECTS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">الدرس (اختياري)</span>
            <input
              className="input w-full"
              value={lessonKey}
              onChange={(e) => setLessonKey(e.target.value)}
              placeholder="مفتاح الدرس زي ما هو في البنك"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">نوع السؤال</span>
            <select className="input w-full" value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMATS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pt-6 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={officialOnly}
              onChange={(e) => setOfficialOnly(e.target.checked)}
            />
            إجابات من الوزارة بس
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="btn-primary px-4 py-2" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span className="mr-2">اعرض الأسئلة</span>
          </button>
          <span className="text-sm text-slate-500">{total} سؤال في البنك بالفلتر ده</span>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </section>

      <section className="card divide-y divide-slate-100">
        {rows.length === 0 && !loading && (
          <p className="p-6 text-sm text-slate-600">
            مفيش أسئلة بالفلتر ده. جرّب مادة تانية أو شيل فلتر الدرس.
          </p>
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
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span
                  className="rounded-full px-2 py-0.5 font-semibold"
                  style={
                    provenance.tone === "official"
                      ? { backgroundColor: "#dcfce7", color: "#166534" }
                      : provenance.tone === "published"
                        ? { backgroundColor: "#e0f2fe", color: "#075985" }
                        : provenance.tone === "question_official"
                          ? { backgroundColor: "#fef3c7", color: "#92400e" }
                          : { backgroundColor: "#fee2e2", color: "#b91c1c" }
                  }
                >
                  {provenance.badge}
                </span>
                <span>{row.format === "mcq" ? "اختيار من متعدد" : "إجابة قصيرة"}</span>
                <span>{row.marks ?? 1} درجة</span>
                {row.options_count > 0 && <span>{row.options_count} اختيارات</span>}
                {row.language === "en" && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">إنجليزي</span>
                )}
                {row.cross_confirmed && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                    متأكد من نسختين (عربي وإنجليزي)
                  </span>
                )}
                {row.check_status === "verified_key_defective" && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                    خلية المفتاح الرسمي كانت معطوبة — الإجابة متحققة من المادة
                  </span>
                )}
                {row.check_status === "verified_magnitude" && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                    المفتاح الرسمي بالمقدار بس
                  </span>
                )}
                {row.figures_count > 0 && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">
                    فيه شكل مقصوص ({row.figures_count})
                  </span>
                )}
                {row.language && row.language !== "ar" && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">
                    {row.language === "fr" ? "السؤال بالفرنساوي" : row.language === "en" ? "السؤال بالإنجليزي" : `لغة السؤال: ${row.language}`}
                  </span>
                )}
                {row.needs_figure && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                    مستني شكل — مش بيدخل ورقة
                  </span>
                )}
                {row.has_figure && row.figures_count === 0 && (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">
                    محتاج شكل ومفيش شكل مرفوع
                  </span>
                )}
                {row.lesson_key && <span>{lessonLabel(row.lesson_key)}</span>}
              </div>
              <p className="leading-7">{bidiText(row.question)}</p>
              {/* ملاحظة الوزارة داخلية: بتفضل في قاعدة البيانات وبتتخفي عن المدرس، زي قرار المالك 08:50. */}
                            <p className="text-xs text-slate-500">{provenance.note}</p>
            </article>
          );
        })}
      </section>

      {/* إسناد نص التنزيل: شروط مشروع التنزيل بتطلب ذكر المصدر ولينك لـ tanzil.net
          في أي موقع أو تطبيق بيستخدم النص. مكان ظاهر للمدرس، مش تعليق في الكود. */}
      <p className="text-xs leading-6 text-slate-500">
        فحص الاقتباسات القرآنية بيقارن بنص{" "}
        <a href="https://tanzil.net" target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
          مشروع التنزيل (tanzil.net)
        </a>
        ، الإصدار ١٫١، فبراير ٢٠٢١ — النص زي ما هو، من غير تغيير.
      </p>
    </div>
  );
}
