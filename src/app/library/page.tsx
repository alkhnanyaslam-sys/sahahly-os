import type { Metadata } from "next";
import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { redirect } from "next/navigation";
import BrandMark from "@/components/BrandMark";
import { getStudentContext } from "@/lib/student-auth";
import { toArabicDigits } from "@/lib/utils";
import { withTimeout } from "@/lib/perf-cache";
import {
  LIBRARY_SOURCE_NOTE,
  TERM_LABELS,
  libraryTree,
  stageForGrade,
} from "@/lib/library";
import { DemoIcon } from "@/components/DemoIcon";

export const metadata: Metadata = publicMetadata({
  title: "مكتبة الكتب الرسمية",
  description: "كتب الوزارة الرسمية للمرحلة الثانوية مصنفة بالصف والمادة، مع بحث وتصفح بالصفحات داخل نظملي.",
  path: "/library",
  index: false,
});
export const dynamic = "force-dynamic";

const PAGE_SIZE = 60;

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

function gradeName(stage: string, grade: string): string {
  // صفوف الابتدائي اسمها في الموقع «الصف الأول» من غير المرحلة، وده ملتبس لما
  // الطالب بيتصفح كل المراحل، فبنكتب المرحلة جنبه. باقي الصفوف اسمها فيه المرحلة.
  if (grade.includes("الابتدائي") || grade.includes("الإعدادي") || grade.includes("الثانوي")) return grade;
  return stage === "الابتدائية" ? `${grade} الابتدائي` : grade;
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; grade?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const [tree, student] = await Promise.all([
    withTimeout(libraryTree(), 6000, { stages: [], indexes: [], total: 0 }),
    withTimeout(getStudentContext(), 5000, null),
  ]);

  // مكتبة الوزارة ملفات PDF ولينكات كتب: دي أداة شغل داخلية، والطالب مالوش
  // دعوة بيها. الطالب بيدخل على مادته ويلاقي اللي هو عايزه، مش على أرشيف
  // الكتب. القرار من صاحب المنصة، 20 ديسمبر.
  const own = await stageForGrade((student as { gradeId?: string | null } | null)?.gradeId ?? null);

  if (student) redirect("/student");
  const ownStage = own?.stage ?? null;
  const stageParam = params.stage && params.stage !== "all" ? params.stage : null;
  // نظملي منصة ثانوي: الافتراضي الثانوية بدل تحميل كل المراحل في صفحة واحدة.
  // «كل المراحل» ما زالت متاحة صراحة من الفلاتر.
  const activeStage = params.stage === "all" ? null : stageParam ?? ownStage ?? "الثانوية";
  const query = (params.q ?? "").trim().slice(0, 80);
  const normalizedQuery = normalizeSearch(query);

  const stageFiltered = activeStage ? tree.stages.filter((s) => s.label === activeStage) : tree.stages;
  const filteredStages = stageFiltered
    .map((stage) => ({
      ...stage,
      grades: stage.grades
        .filter((grade) => !params.grade || grade.label === params.grade)
        .map((grade) => ({
          ...grade,
          subjects: grade.subjects
            .map((subject) => ({
              ...subject,
              books: normalizedQuery
                ? subject.books.filter((book) =>
                    normalizeSearch(`${book.title} ${subject.subject} ${grade.label} ${stage.label}`).includes(normalizedQuery)
                  )
                : subject.books,
            }))
            .filter((subject) => subject.books.length > 0),
        }))
        .filter((grade) => grade.subjects.length > 0),
    }))
    .filter((stage) => stage.grades.length > 0);

  const shownCount = filteredStages.reduce(
    (sum, stage) =>
      sum + stage.grades.reduce((gradeSum, grade) => gradeSum + grade.subjects.reduce((subjectSum, subject) => subjectSum + subject.books.length, 0), 0),
    0
  );
  const pageCount = Math.max(1, Math.ceil(shownCount / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const currentPage = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), pageCount) : 1;
  let bookIndex = 0;
  const visibleStages = filteredStages
    .map((stage) => ({
      ...stage,
      grades: stage.grades
        .map((grade) => ({
          ...grade,
          subjects: grade.subjects
            .map((subject) => ({
              ...subject,
              books: subject.books.filter(() => {
                const index = bookIndex++;
                return index >= (currentPage - 1) * PAGE_SIZE && index < currentPage * PAGE_SIZE;
              }),
            }))
            .filter((subject) => subject.books.length > 0),
        }))
        .filter((grade) => grade.subjects.length > 0),
    }))
    .filter((stage) => stage.grades.length > 0);

  const openGrade = params.grade ?? null;
  const pageHref = (page: number) => {
    const next = new URLSearchParams();
    if (params.stage) next.set("stage", params.stage);
    if (params.grade) next.set("grade", params.grade);
    if (query) next.set("q", query);
    if (page > 1) next.set("page", String(page));
    const suffix = next.toString();
    return suffix ? `/library?${suffix}` : "/library";
  };

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <header>
        <span className="flex items-center gap-2.5">
          <BrandMark className="h-10 w-10 shrink-0" />
          <span className="text-xs font-extrabold tracking-wide text-brand dark:text-blue-400">نظملي</span>
        </span>
        <h1 className="title mt-1">مكتبة الكتب الرسمية</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          كتب الطالب الرسمية للمرحلة الثانوية أولًا، مرتبة صفًا ثم مادة. ابحث أو صفّي المرحلة، واضغط أي كتاب وهيتفتح الملف الرسمي نفسه.
        </p>
        <p className="mt-2 text-xs font-semibold text-ink-muted">
          {toArabicDigits(tree.total)} كتاب في الفهرس · نتيجة الفلتر {toArabicDigits(shownCount)} · صفحة {toArabicDigits(currentPage)} من {toArabicDigits(pageCount)}
          {ownStage ? ` · مرحلتك: ${ownStage}` : ""}
        </p>
      </header>

      <form method="get" action="/library" className="flex flex-wrap gap-2" role="search">
        {params.stage ? <input type="hidden" name="stage" value={params.stage} /> : null}
        {params.grade ? <input type="hidden" name="grade" value={params.grade} /> : null}
        <label className="sr-only" htmlFor="library-search">ابحث في المكتبة</label>
        <input
          id="library-search"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="ابحث باسم الكتاب أو المادة أو الصف"
          className="input min-h-11 min-w-0 flex-1"
        />
        <button type="submit" className="btn-student min-h-11 px-5">ابحث</button>
        {query ? (
          <Link href={pageHref(1).replace(/([?&])q=[^&]*&?/, "$1").replace(/[?&]$/, "")} className="btn-student min-h-11 px-4">
            امسح البحث
          </Link>
        ) : null}
      </form>

      <nav aria-label="المراحل" className="flex flex-wrap gap-2">
        <Link
          href={`/library?stage=all${query ? `&q=${encodeURIComponent(query)}` : ""}`}
          className={`flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
            activeStage ? "border-line bg-surface text-ink-soft hover:text-ink" : "border-blue-300 dark:border-blue-800 bg-brand-soft dark:bg-blue-950 text-navy dark:text-blue-100"
          }`}
        >
          كل المراحل
        </Link>
        {tree.stages.map((stage) => {
          const active = activeStage === stage.label;
          return (
            <Link
              key={stage.key}
              href={`/library?stage=${encodeURIComponent(stage.label)}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${
                active ? "border-blue-300 dark:border-blue-800 bg-brand-soft dark:bg-blue-950 text-navy dark:text-blue-100" : "border-line bg-surface text-ink-soft hover:text-ink"
              }`}
            >
              {stage.label}
              <span className="text-xs font-normal text-ink-muted">{toArabicDigits(stage.total)}</span>
            </Link>
          );
        })}
      </nav>

      {tree.total === 0 ? (
        <p role="alert" className="rounded-card border border-warning-100 dark:border-warning-700/40 bg-warning-50 dark:bg-warning-700/10 p-4 text-sm font-semibold text-warning-700 dark:text-warning-100">
          مقدرناش نقرا قايمة الكتب دلوقتي. حدّث الصفحة وجرّب تاني.
        </p>
      ) : visibleStages.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-ink">مفيش كتب مطابقة للبحث والفلتر دول.</p>
          <Link href={`/library?stage=all${query ? `&q=${encodeURIComponent(query)}` : ""}`} className="btn-student mt-3 inline-flex px-4 py-2 text-sm">
            اعرض كل المراحل وامسح الفلاتر
          </Link>
        </div>
      ) : null}

      {visibleStages.map((stage) => (
        <section key={stage.key} className="space-y-3">
          {activeStage ? null : (
            <h2 className="pt-2 text-lg font-extrabold text-ink">
              {stage.label}
              <span className="ms-2 text-xs font-normal text-ink-muted">{toArabicDigits(stage.total)} كتاب</span>
            </h2>
          )}

          {stage.grades.map((grade) => {
            const isOwnGrade = openGrade
              ? openGrade === grade.label
              : Boolean(own?.grade && own.grade === grade.label && stage.label === ownStage);
            return (
              <details
                key={grade.key}
                open={isOwnGrade}
                className="border-t border-line py-2"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink">
                    <DemoIcon name="book" size={16} className="text-brand-deep dark:text-blue-300" />
                    {gradeName(stage.label, grade.label)}
                  </span>
                  <span className="text-xs font-semibold text-ink-muted">
                    {toArabicDigits(grade.subjects.length)} مادة · {toArabicDigits(grade.subjects.reduce((sum, subject) => sum + subject.books.length, 0))} كتاب في الصفحة
                  </span>
                </summary>

                <div className="mt-3 space-y-3">
                  {grade.subjects.map((subject) => (
                    <div key={subject.subject}>
                      <h3 className="text-xs font-bold text-ink-soft">{subject.subject}</h3>
                      <ul className="mt-1 divide-y divide-line">
                        {subject.books.map((book) => (
                          <li key={book.id}>
                            <a
                              href={book.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex min-h-11 items-center justify-between gap-3 px-1 py-2 text-sm text-ink transition-colors hover:bg-surface-muted"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold">{book.title}</span>
                                <span className="block truncate text-[11px] text-ink-muted">
                                  {TERM_LABELS["Term1"]} · كتاب الطالب
                                </span>
                              </span>
                              <DemoIcon name="external" size={15} className="shrink-0 text-ink-muted" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </section>
      ))}

      {pageCount > 1 ? (
        <nav aria-label="صفحات المكتبة" className="flex items-center justify-between gap-3 border-t border-line pt-4">
          {currentPage > 1 ? (
            <Link href={pageHref(currentPage - 1)} className="btn-student min-h-11 px-4">الصفحة اللي قبلها</Link>
          ) : <span />}
          <span className="text-sm font-semibold text-ink-muted">صفحة {toArabicDigits(currentPage)} من {toArabicDigits(pageCount)}</span>
          {currentPage < pageCount ? (
            <Link href={pageHref(currentPage + 1)} className="btn-student min-h-11 px-4">الصفحة اللي بعدها</Link>
          ) : <span />}
        </nav>
      ) : null}

      <section className="border-t border-line pt-4">
        <h2 className="text-sm font-bold text-ink">اللي في المكتبة واللي مش فيها</h2>
        <ul className="mt-2 space-y-1 text-xs leading-6 text-ink-soft">
          <li>
            موجود: الفصل الدراسي الأول لكل صفوف الابتدائية والإعدادية والثانوية —{" "}
            {toArabicDigits(tree.total)} كتاب.
          </li>
          <li>مش موجود: الفصل الدراسي الثاني، ورياض الأطفال، والبكالوريا المصرية — لسه ما اتنشروش في الفهرس الرسمي اللي بنقرا منه.</li>
        </ul>
        <p className="mt-2 text-xs leading-6 text-ink-muted">{LIBRARY_SOURCE_NOTE}</p>
      </section>


    </main>
  );
}
