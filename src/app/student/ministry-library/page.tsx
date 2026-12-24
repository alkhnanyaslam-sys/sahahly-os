import type { Metadata } from "next";
import { BookMarked, BookOpen, ExternalLink } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import { toArabicDigits } from "@/lib/utils";
import { withTimeout } from "@/lib/perf-cache";
import { LIBRARY_SOURCE_NOTE, libraryTree, stageForGrade } from "@/lib/library";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "مكتبة الوزارة" };
export const dynamic = "force-dynamic";

/**
 * مكتبة الوزارة (اسم قسم فقط، بلا أي شعار): الكتب الرسمية لمرحلة الطالب
 * من نفس مصدر المكتبة الحقيقي، وكل كتاب بيفتح ملفه الرسمي.
 */
export default async function StudentMinistryLibraryPage() {
  const student = await requireStudent();
  const [tree, own] = await Promise.all([
    withTimeout(libraryTree(), 6000, { stages: [], indexes: [], total: 0 }),
    stageForGrade(student.gradeId).catch(() => null),
  ]);
  const stages = own ? tree.stages.filter((s) => s.label === own.stage) : tree.stages;
  const shown = stages.length ? stages : tree.stages;
  return (
    <PageShell>
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={BookMarked} demoIcon="landmark" tone="teal" title="مكتبة الوزارة"
        description={`كتب الطالب الرسمية${own ? ` لمرحلتك (${own.stage})` : ""}، مرتبة صف ثم مادة. اضغط أي كتاب وهيتفتح الملف الرسمي نفسه.`}
        className="mt-5" />
      {tree.total === 0 ? (
        <div className="mt-5">
          <EmptyState icon={BookMarked} tone="violet" title="مقدرناش نقرا قايمة الكتب دلوقتي"
            description="حدّث الصفحة وجرّب تاني بعد شوية." />
        </div>
      ) : shown.map((stage) => (
        <section key={stage.key} className="card mt-5 p-4 sm:p-5" aria-label={stage.label}>
          <h2 className="text-base font-extrabold text-ink">{stage.label}
            <span className="ms-2 text-xs font-semibold text-ink-muted">{toArabicDigits(stage.total)} كتاب</span></h2>
          {stage.grades.map((grade) => (
            <details key={grade.key} open={Boolean(own && own.grade === grade.label)} className="border-t border-line py-2 mt-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-ink">
                  <BookOpen size={16} aria-hidden="true" /> {grade.label}</span>
                <span className="text-xs font-semibold text-ink-muted">
                  {toArabicDigits(grade.subjects.length)} مادة · {toArabicDigits(grade.total)} كتاب</span>
              </summary>
              <div className="mt-3 space-y-3">
                {grade.subjects.map((subject) => (
                  <div key={subject.subject}>
                    <h3 className="text-xs font-bold text-ink-soft">{subject.subject}</h3>
                    <ul className="mt-1 divide-y divide-line">
                      {subject.books.map((book) => (
                        <li key={book.id}>
                          <a href={book.url} target="_blank" rel="noopener noreferrer"
                            className="flex min-h-11 items-center justify-between gap-3 px-1 py-2 text-sm text-ink transition-colors hover:bg-surface-muted">
                            <span className="min-w-0 truncate font-semibold">{book.title}</span>
                            <ExternalLink size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </section>
      ))}
      <p className="mt-4 text-xs leading-6 text-ink-muted">{LIBRARY_SOURCE_NOTE}</p>
    </PageShell>
  );
}
