import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ExternalLink } from "lucide-react";
import { getStudentContext } from "@/lib/student-auth";
import { toArabicDigits } from "@/lib/utils";
import {
  LIBRARY_REFRESH_NOTE,
  LIBRARY_SOURCE_NOTE,
  TERM_LABELS,
  libraryTree,
  stageForGrade,
} from "@/lib/library";

export const metadata: Metadata = { title: "مكتبة الوزارة" };
export const dynamic = "force-dynamic";

function gradeName(stage: string, grade: string): string {
  // صفوف الابتدائي اسمها في الموقع «الصف الأول» من غير المرحلة، وده ملتبس لما
  // الطالب بيتصفح كل المراحل، فبنكتب المرحلة جنبه. باقي الصفوف اسمها فيه المرحلة.
  if (grade.includes("الابتدائي") || grade.includes("الإعدادي") || grade.includes("الثانوي")) return grade;
  return stage === "الابتدائية" ? `${grade} الابتدائي` : grade;
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; grade?: string }>;
}) {
  const params = await searchParams;
  const [tree, student] = await Promise.all([libraryTree(), getStudentContext()]);

  const own = await stageForGrade(student?.gradeId ?? null);
  const ownStage = own?.stage ?? null;
  const stageParam = params.stage && params.stage !== "all" ? params.stage : null;
  const activeStage = stageParam ?? ownStage ?? null;

  const visibleStages = activeStage ? tree.stages.filter((s) => s.label === activeStage) : tree.stages;
  const shownCount = visibleStages.reduce((sum, s) => sum + s.total, 0);

  const openGrade = params.grade ?? null;

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">مكتبة الوزارة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          كتب الطالب الرسمية لكل المراحل، مرتبة مرحلة ثم صف ثم مادة. اضغط أي كتاب وهيتفتح ملف الوزارة نفسه.
        </p>
        <p className="mt-2 text-xs font-semibold text-ink-muted">
          {toArabicDigits(tree.total)} كتاب · الظاهر دلوقتي {toArabicDigits(shownCount)}
          {ownStage ? ` · مرحلتك: ${ownStage}` : ""}
        </p>
      </header>

      <nav aria-label="المراحل" className="flex flex-wrap gap-2">
        <Link
          href="/library?stage=all"
          className={`flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
            activeStage ? "border-line bg-surface text-ink-soft hover:text-ink" : "border-sky-300 bg-sky-50 text-sky-900"
          }`}
        >
          كل المراحل
        </Link>
        {tree.stages.map((stage) => {
          const active = activeStage === stage.label;
          return (
            <Link
              key={stage.key}
              href={`/library?stage=${encodeURIComponent(stage.label)}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${
                active ? "border-sky-300 bg-sky-50 text-sky-900" : "border-line bg-surface text-ink-soft hover:text-ink"
              }`}
            >
              {stage.label}
              <span className="text-xs font-normal text-ink-muted">{toArabicDigits(stage.total)}</span>
            </Link>
          );
        })}
      </nav>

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
                className="rounded-card border border-line bg-white p-4"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink">
                    <BookOpen size={16} className="text-sky-700" aria-hidden="true" />
                    {gradeName(stage.label, grade.label)}
                  </span>
                  <span className="text-xs font-semibold text-ink-muted">
                    {toArabicDigits(grade.subjects.length)} مادة · {toArabicDigits(grade.total)} كتاب
                  </span>
                </summary>

                <div className="mt-3 space-y-3">
                  {grade.subjects.map((subject) => (
                    <div key={subject.subject}>
                      <h3 className="text-xs font-bold text-ink-soft">{subject.subject}</h3>
                      <ul className="mt-1.5 space-y-1.5">
                        {subject.books.map((book) => (
                          <li key={book.id}>
                            <a
                              href={book.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm text-ink transition-colors hover:border-sky-300 hover:bg-sky-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold">{book.title}</span>
                                <span className="block truncate text-[11px] text-ink-muted">
                                  {TERM_LABELS["Term1"]} · كتاب الطالب
                                </span>
                              </span>
                              <ExternalLink size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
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

      <section className="rounded-card border border-line bg-surface-muted p-4">
        <h2 className="text-sm font-bold text-ink">اللي في المكتبة واللي مش فيها</h2>
        <ul className="mt-2 space-y-1 text-xs leading-6 text-ink-soft">
          <li>
            موجود: الفصل الدراسي الأول لكل صفوف الابتدائية والإعدادية والثانوية —{" "}
            {toArabicDigits(tree.total)} كتاب.
          </li>
          <li>مش موجود: الفصل الدراسي الثاني، ورياض الأطفال، والبكالوريا المصرية — الوزارة ما نشرتهمش في الفهرس اللي بنقرا منه.</li>
        </ul>
        <p className="mt-2 text-xs leading-6 text-ink-muted">{LIBRARY_SOURCE_NOTE}</p>
      </section>

      <section className="rounded-card border border-line bg-white p-4">
        <h2 className="text-sm font-bold text-ink">فهارس الوزارة</h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">{LIBRARY_REFRESH_NOTE}</p>
        <ul className="mt-3 space-y-2">
          {tree.indexes.map((index) => (
            <li key={index.section} className="flex items-start justify-between gap-3 text-xs">
              <a
                href={index.indexUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-sky-700 hover:underline"
              >
                {index.section}
              </a>
              <span className="shrink-0 text-ink-muted">
                {index.rowCount === null ? "—" : `${toArabicDigits(index.rowCount)} صف`}
                {index.status === "blocked" ? " · مرفوض من السيرفر" : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
