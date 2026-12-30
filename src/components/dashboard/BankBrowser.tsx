"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";
import { bidiText } from "@/lib/bidi";
import {
  BankScopeFields,
  LockedSubjectField,
  PartialMultiSelect,
  type PublicPartial,
} from "@/components/dashboard/TeacherBankScope";
import type { TeacherBankScope } from "@/lib/teacher-bank-core";

interface Row {
  id: string;
  subject: string;
  grade: number | null;
  system: string | null;
  track: string | null;
  partial_label: string | null;
  format: string;
  question: string;
  marks: number | null;
  answer_status: string;
  source: string | null;
  options: string[];
  options_count: number;
  correct_index: number | null;
  explanation: string;
  has_figure: boolean;
  figures_count: number;
  language: string | null;
  check_status: string | null;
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
 * بنك أسئلة المدرس — قراءة بس، ومقفول على مادته بس (قاعدة إسلام:
 * «مدرس اختار مادة مفيش غير المادة دي بس جوه»): مفيش اختيار مادة،
 * والنطاق صف/نظام/شعبة واحد، والجزئيات قائمة منهجية نظيفة
 * اختيارها متعدد ومدمج.
 */
export default function BankBrowser({ lockedSubject }: { lockedSubject: string }) {
  const subject = lockedSubject;
  const [scope, setScope] = useState<TeacherBankScope>({
    grade: 3,
    system: "general",
    track: null,
  });
  const [partials, setPartials] = useState<PublicPartial[]>([]);
  const [partialsLoading, setPartialsLoading] = useState(false);
  const [selectedPartialIds, setSelectedPartialIds] = useState<string[]>([]);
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
        grade: String(scope.grade),
        system: scope.system,
        format,
        official_only: officialOnly ? "1" : "0",
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (scope.track) params.set("track", scope.track);
      if (selectedPartialIds.length > 0) {
        params.set("partial_ids", selectedPartialIds.join(","));
      }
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
  }, [subject, scope, selectedPartialIds, format, officialOnly, search, page]);

  useEffect(() => {
    let alive = true;
    setPartialsLoading(true);
    void (async () => {
      try {
        const params = new URLSearchParams({
          subject,
          grade: String(scope.grade),
          system: scope.system,
        });
        if (scope.track) params.set("track", scope.track);
        const response = await fetch(`/api/teacher/bank/lessons?${params.toString()}`);
        if (!response.ok) throw new Error("partials");
        const payload = (await response.json()) as { partials?: PublicPartial[] };
        if (!alive) return;
        const list = Array.isArray(payload.partials) ? payload.partials : [];
        setPartials(list);
        setSelectedPartialIds((current) =>
          current.filter((id) => list.some((item) => item.id === id))
        );
      } catch {
        if (alive) setPartials([]);
      } finally {
        if (alive) setPartialsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [subject, scope]);

  // تأخير بسيط: الكتابة في البحث ما تبعتش طلب مع كل حرف.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 350);
    return () => window.clearTimeout(timer);
  }, [load]);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  // سحب سؤال كتبه المدرس بنفسه ولسه بانتظار المراجعة — الخادم بيتحقق من
  // الملكية والحالة، والزر هنا بيظهر بس على الصفوف اللي ينطبق عليها الشرط.
  async function deleteOwnQuestion(row: Row) {
    if (!window.confirm("تحذف سؤالك ده؟ هو لسه بانتظار المراجعة ومش منشور للطلاب.")) return;
    setDeletingId(row.id);
    setError(null);
    try {
      const response = await fetch(`/api/teacher/bank/questions?id=${encodeURIComponent(row.id)}`, {
        method: "DELETE",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setError(payload?.error ?? "مقدرناش نحذف السؤال. جرّب تاني.");
        return;
      }
      setRows((current) => current.filter((item) => item.id !== row.id));
      setTotal((current) => Math.max(0, current - 1));
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setDeletingId(null);
    }
  }

  function clearFilters() {
    setSelectedPartialIds([]);
    setFormat("");
    setSearch("");
    setOfficialOnly(true);
    setPage(0);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="تصفية بنك الأسئلة" subtitle={`مادتك ${subject} بس — الصف والنظام والشعبة والجزئيات ونوع السؤال`} icon="sliders" tone="violet" bodyClassName="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <LockedSubjectField subject={subject} />
          <BankScopeFields
            scope={scope}
            onChange={(next) => {
              setScope(next);
              setSelectedPartialIds([]);
              setPage(0);
            }}
          />
          <label className="block text-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">نوع السؤال</span>
            <select className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full" value={format} onChange={(e) => { setFormat(e.target.value); setPage(0); }}>
              {FORMATS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)] lg:pt-6">
            <input
              type="checkbox"
              className="size-4 accent-[#1457e6]"
              checked={officialOnly}
              onChange={(e) => { setOfficialOnly(e.target.checked); setPage(0); }}
            />
            إجابات من الوزارة بس
          </label>
        </div>
        <PartialMultiSelect
          partials={partials}
          selectedIds={selectedPartialIds}
          onChange={(ids) => {
            setSelectedPartialIds(ids);
            setPage(0);
          }}
          loading={partialsLoading}
        />
        <label className="block text-sm">
          <span className="mb-1 block text-[light-dark(#334155,#c3d2ea)]">بحث في نص السؤال (اختياري)</span>
          <input
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 w-full"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="كلمة من السؤال"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="nz-ghost-btn px-4 py-2" onClick={clearFilters} disabled={loading}>
            مسح الفلاتر
          </button>
          <button type="button" className="nz-btn nz-sm px-4 py-2" onClick={() => void load()} disabled={loading}>
            {loading ? <DemoIcon name="loader" className="h-4 w-4 animate-spin" /> : <DemoIcon name="search" className="h-4 w-4" />}
            <span className="mr-2">اعرض الأسئلة</span>
          </button>
          <StatusPill tone="violet" dot={false}>{toArabicDigits(total)} سؤال بالفلتر ده</StatusPill>
        </div>
        {error && <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">{error}</p>}
      </SectionCard>

      <SectionCard title="الأسئلة" subtitle="الأسئلة المطابقة للفلتر" icon="book" tone="violet">
        <div className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
        {rows.length === 0 && loading && (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-11 w-full" />
            <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-11 w-5/6" />
            <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-11 w-2/3" />
            <span className="sr-only">بيحمّل الأسئلة…</span>
          </div>
        )}
        {rows.length === 0 && !loading && (
          <EmptyState icon="book" tone="violet" title="مفيش أسئلة بالفلتر ده" body="شيل تحديد الجزئيات أو وسّع البحث — البنك على مادتك بس." />
        )}
        {rows.map((row) => {
          return (
            <article key={row.id} className="space-y-1.5 px-4 py-3.5 transition-colors hover:bg-[light-dark(#f5f8fd,#16243f)] sm:px-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                <span>{FORMATS.find((item) => item.value === row.format)?.label ?? row.format}</span>
                <span>{row.marks ?? 1} درجة</span>
                {row.options_count > 0 && <span>{row.options_count} اختيارات</span>}
                {row.language === "en" && (
                  <StatusPill tone="quiet" dot={false}>إنجليزي</StatusPill>
                )}
                {row.source === "teacher_entry" && row.answer_status === "held" && (
                  <button
                    type="button"
                    className="nz-ghost-btn px-3 py-1 text-xs"
                    disabled={deletingId === row.id}
                    onClick={() => void deleteOwnQuestion(row)}
                  >
                    {deletingId === row.id ? "بيتحذف…" : "احذف سؤالي"}
                  </button>
                )}
                {row.cross_confirmed && (
                  <StatusPill tone="success">متأكد من نسختين (عربي وإنجليزي)</StatusPill>
                )}
                {row.figures_count > 0 && (
                  <StatusPill tone="blue" dot={false}>فيه شكل مقصوص ({toArabicDigits(row.figures_count)})</StatusPill>
                )}
                {row.language && row.language !== "ar" && (
                  <StatusPill tone="blue" dot={false}>
                    {row.language === "fr" ? "السؤال بالفرنساوي" : row.language === "en" ? "السؤال بالإنجليزي" : `لغة السؤال: ${row.language}`}
                  </StatusPill>
                )}
                {row.needs_figure && (
                  <StatusPill tone="amber">مستني شكل — مش بيدخل ورقة</StatusPill>
                )}
                {row.has_figure && row.figures_count === 0 && (
                  <StatusPill tone="danger">محتاج شكل ومفيش شكل مرفوع</StatusPill>
                )}
                {row.partial_label && <span>{row.partial_label}</span>}
              </div>
              <p className="font-semibold leading-8 text-[light-dark(#0a1e46,#f2f6ff)]">{bidiText(row.question)}</p>
              {Array.isArray(row.options) && row.options.length > 0 ? (
                <ul className="grid gap-1.5 pt-1 text-sm sm:grid-cols-2">
                  {row.options.map((option, optionIndex) => (
                    <li
                      key={optionIndex}
                      className={`flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 ${
                        optionIndex === row.correct_index
                          ? "bg-[light-dark(#e6f5ec,#0f2c1c)] font-extrabold text-[light-dark(#14663a,#7fe3ae)]"
                          : "text-[light-dark(#334155,#c3d2ea)]"
                      }`}
                    >
                      {optionIndex === row.correct_index ? (
                        <DemoIcon name="check" size={14} aria-hidden="true" />
                      ) : null}
                      {bidiText(option)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {row.explanation ? (
                <div className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#f8fafc,#101b31)] px-3 py-2">
                  <p className="text-xs font-extrabold text-[light-dark(#0d43b8,#9dc2ff)]">الشرح</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
                    {bidiText(row.explanation)}
                  </p>
                </div>
              ) : null}
            </article>
          );
        })}
        </div>
      </SectionCard>

      {total > PAGE_SIZE ? (
        <nav className="flex items-center justify-between gap-3" aria-label="صفحات البنك">
          <button type="button" className="nz-ghost-btn px-4 py-2" disabled={loading || page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
            السابق
          </button>
          <span className="text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
            صفحة {toArabicDigits(page + 1)} من {toArabicDigits(Math.max(1, Math.ceil(total / PAGE_SIZE)))}
          </span>
          <button type="button" className="nz-ghost-btn px-4 py-2" disabled={loading || (page + 1) * PAGE_SIZE >= total} onClick={() => setPage((value) => value + 1)}>
            التالي
          </button>
        </nav>
      ) : null}

      {/* إسناد نص التنزيل: شروط مشروع التنزيل بتطلب ذكر المصدر ولينك لـ tanzil.net
          في أي موقع أو تطبيق بيستخدم النص. مكان ظاهر للمدرس، مش تعليق في الكود. */}
      <p className="text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
        فحص الاقتباسات القرآنية بيقارن بنص{" "}
        <a href="https://tanzil.net" target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
          مشروع التنزيل (tanzil.net)
        </a>
        ، الإصدار ١٫١، فبراير ٢٠٢١ — النص زي ما هو، من غير تغيير.
      </p>
    </div>
  );
}
