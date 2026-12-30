import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import {
  ANSWER_STATUSES,
  ANSWER_STATUS_LABELS,
  filtersAreIndexed,
  filtersToSearchParams,
  FORMAT_LABELS,
  ISSUE_LABELS,
  LANGUAGE_LABELS,
  LANGUAGES,
  parseQuestionFilters,
  QUESTION_FORMATS,
} from "@/lib/owner-question-shared";
import {
  applyQuestionFilters,
  applyQuestionSort,
  bankTable,
  duplicateOptionIds,
  loadSourceBooks,
  tableOf,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { EmptyState, Field, FilterForm, Pagination } from "@/components/owner/ui";
import { Metric, OwnerHead } from "../_demo";
import { ImportQuestions } from "@/components/owner/ImportQuestions";
import { QuestionsTable, type QuestionListRow } from "@/components/owner/QuestionsTable";

export const metadata: Metadata = { title: "بنك الأسئلة" };
export const dynamic = "force-dynamic";

const LIST_COLUMNS =
  "id, subject, topic, format, language, question, options, correct_index, model_answer, explanation, source_book, answer_status, hold_reason, needs_figure, has_figure, created_at";

export default async function OwnerQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminScope("content.view");
  const params = await searchParams;
  const filters = parseQuestionFilters(params);
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") urlParams.set(key, value);
  }
  const { page, pageSize, from, to } = parsePage(urlParams, 25);
  const admin = createAdminClient();

  // خيارات الفلاتر من الكاش والسجل الصغير — لا مسح للبنك.
  const [subjectsCache, sourceBooks] = await Promise.all([
    tableOf(admin, "bank_subjects_cache")
      .select("subject, count")
      .order("count", { ascending: false })
      .limit(100)
      .abortSignal(ownerTimeout()),
    loadSourceBooks(admin),
  ]);
  const subjectOptions: { subject: string; count: number }[] =
    !subjectsCache.error && Array.isArray(subjectsCache.data)
      ? subjectsCache.data
      : [];

  const indexed = filtersAreIndexed(filters) && filters.issue !== "duplicate_options";
  let query = bankTable(admin).select(LIST_COLUMNS, {
    count: indexed ? "exact" : "estimated",
  });
  query = applyQuestionFilters(query, filters);

  let issueUnavailable = false;
  if (filters.issue === "duplicate_options") {
    const ids = await duplicateOptionIds(admin, 1000);
    if (ids === null) issueUnavailable = true;
    else
      query = query.in(
        "id",
        ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]
      );
  }

  const { data, error, count } = issueUnavailable
    ? { data: null, error: new Error("view unavailable"), count: null }
    : await applyQuestionSort(query, filters.sort)
        .range(from, to)
        .abortSignal(ownerTimeout(10000));

  const rows = (Array.isArray(data) ? data : []) as QuestionListRow[];
  const total = typeof count === "number" ? count : null;
  const pages = pageCount(total, pageSize);
  const exportParams = filtersToSearchParams(filters);
  const pageExportParams = new URLSearchParams(exportParams);
  pageExportParams.set("scope", "page");
  pageExportParams.set("page", String(page));
  pageExportParams.set("pageSize", String(pageSize));
  const filteredExportParams = new URLSearchParams(exportParams);
  filteredExportParams.set("scope", "filtered");

  const paginationParams: Record<string, string | undefined> = {};
  for (const [key, value] of exportParams.entries()) paginationParams[key] = value;
  paginationParams.pageSize = String(pageSize);

  return (
    <div className="space-y-5">
      <OwnerHead
        title="بنك الأسئلة"
        sub="إظهار وحجز الأسئلة ومراجعة الشرح والصور — المحجوب لا يصل للطالب."
      extra={<>
        <Link href="/owner/questions/new" className="nz-x-btn sm">
          <DemoIcon name="plus" size={16} /> سؤال جديد
        </Link>
        <a
          href={`/api/owner/questions/export?${pageExportParams.toString()}`}
          className="nz-x-ghost"
        >
          <DemoIcon name="download" size={16} /> تصدير الصفحة CSV
        </a>
        <a
          href={`/api/owner/questions/export?${filteredExportParams.toString()}`}
          className="nz-x-ghost"
        >
          <DemoIcon name="download" size={16} /> تصدير المفلتر (حد 5,000)
        </a>
      </>} />
      <div className="nz-x-metrics">
        <Metric label="جاهز للطالب (كاش المواد)" value={subjectOptions.length ? formatNumber(subjectOptions.reduce((sum, o) => sum + Number(o.count || 0), 0)) : "—"} detail={subjectOptions.length ? `في ${formatNumber(subjectOptions.length)} مادة` : "كاش الملخص غير متاح حاليًا"} />
        <Metric label="المطابق للفلاتر" value={total === null ? "—" : formatNumber(total)} detail="عدّ مفهرس أو تقديري موسوم حسب الفلتر" />
        <Metric label="المصادر المسجلة" value={formatNumber(sourceBooks.rows?.length ?? 0)} detail="من سجل المصادر" href="/owner/books" />
        <Metric label="الجودة والحجز" value="مراجعة" detail="المحجوب لا يصل للطالب" href="/owner/quality" />
      </div>

      <FilterForm action="/owner/questions">
        <Field label="بحث نصي في السؤال">
          <input className="nz-x-input" name="q" defaultValue={filters.q} placeholder="جزء من نص السؤال…" />
        </Field>
        <Field label="المادة">
          <select className="nz-x-input" name="subject" defaultValue={filters.subject}>
            <option value="">كل المواد</option>
            {subjectOptions.map((option) => (
              <option key={option.subject} value={option.subject}>
                {option.subject} ({formatNumber(Number(option.count))})
              </option>
            ))}
            {filters.subject &&
            !subjectOptions.some((option) => option.subject === filters.subject) ? (
              <option value={filters.subject}>{filters.subject}</option>
            ) : null}
          </select>
        </Field>
        <Field label="الموضوع يحتوي">
          <input className="nz-x-input" name="topic" defaultValue={filters.topic} />
        </Field>
        <Field label="مصدر الكتاب">
          <select className="nz-x-input" name="source_book" defaultValue={filters.sourceBook}>
            <option value="">كل المصادر</option>
            {sourceBooks.rows.map((book) => (
              <option key={book.name} value={book.name}>
                {book.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="حالة الإجابة">
          <select className="nz-x-input" name="answer_status" defaultValue={filters.answerStatus}>
            <option value="">كل الحالات</option>
            {ANSWER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {ANSWER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="النوع">
          <select className="nz-x-input" name="format" defaultValue={filters.format}>
            <option value="">كل الأنواع</option>
            {QUESTION_FORMATS.map((format) => (
              <option key={format} value={format}>
                {FORMAT_LABELS[format]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="اللغة">
          <select className="nz-x-input" name="language" defaultValue={filters.language}>
            <option value="">كل اللغات</option>
            {LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {LANGUAGE_LABELS[language]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="يحتاج صورة">
          <select className="nz-x-input" name="needs_figure" defaultValue={filters.needsFigure}>
            <option value="">الكل</option>
            <option value="1">يحتاج صورة</option>
            <option value="0">لا يحتاج</option>
          </select>
        </Field>
        <Field label="مشكلة جودة">
          <select className="nz-x-input" name="issue" defaultValue={filters.issue}>
            <option value="">بلا فلتر جودة</option>
            {Object.entries(ISSUE_LABELS).map(([issue, label]) => (
              <option key={issue} value={issue}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="سبب الحجز (مطابق)">
          <input className="nz-x-input" name="hold_reason" defaultValue={filters.holdReason} />
        </Field>
        <Field label="الترتيب">
          <select className="nz-x-input" name="sort" defaultValue={filters.sort}>
            <option value="newest">الأحدث أولًا</option>
            <option value="oldest">الأقدم أولًا</option>
            <option value="updated">آخر تعديل</option>
            <option value="subject">المادة أبجديًا</option>
          </select>
        </Field>
        <Field label="حجم الصفحة">
          <select className="nz-x-input" name="pageSize" defaultValue={String(pageSize)}>
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {formatNumber(size)}
              </option>
            ))}
          </select>
        </Field>
      </FilterForm>

      <ImportQuestions />

      {error ? (
        <p role="alert" className="nz-x-alert error">
          {issueUnavailable
            ? "قائمة الاختيارات المكررة (v_duplicate_option_rows) غير متاحة في هذه البيئة."
            : "تعذّرت قراءة الأسئلة — القاعدة مشغولة غالبًا. جرّب تضييق الفلاتر أو إعادة التحميل."}
        </p>
      ) : rows.length === 0 ? (
        <EmptyState title="لا أسئلة مطابقة" description="غيّر الفلاتر أو امسحها لعرض البنك." />
      ) : (
        <>
          <p className="text-sm font-semibold nz-x-muted">
            {total === null
              ? `عرض ${formatNumber(rows.length)} سؤال في هذه الصفحة`
              : `${indexed ? "الإجمالي المطابق" : "الإجمالي المطابق تقريبًا"}: ${formatNumber(total)} سؤال`}
            {!indexed && total !== null
              ? " (عدّ تقديري حمايةً للقاعدة مع فلاتر غير مفهرسة)"
              : ""}
          </p>
          <QuestionsTable rows={rows} />
          <Pagination
            basePath="/owner/questions"
            page={page}
            pages={pages}
            searchParams={paginationParams}
          />
        </>
      )}
    </div>
  );
}
