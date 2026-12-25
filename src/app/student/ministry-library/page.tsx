import type { Metadata } from "next";
import { BookMarked } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import { toArabicDigits } from "@/lib/utils";
import { withTimeout } from "@/lib/perf-cache";
import { LIBRARY_SOURCE_NOTE, libraryTree, stageForGrade } from "@/lib/library";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import { SubjectGlyph, subjectStyle } from "@/components/student/DemoBodies";
import Link from "next/link";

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
      <StudentSections variant="bar" />
      <PageHeader icon={BookMarked} demoIcon="landmark" tone="teal" title="مكتبة الوزارة"
        description={`كتب ونماذج وأسئلة رسمية لموادك${own ? ` — ${own.stage}` : ""}. اضغط أي كتاب وهيتفتح الملف الرسمي نفسه.`}
        className="mt-5" />
      {tree.total === 0 ? (
        <EmptyState icon={BookMarked} demoIcon="landmark" tone="violet" title="مقدرناش نقرا قايمة الكتب دلوقتي"
          description="حدّث الصفحة وجرّب تاني بعد شوية." />
      ) : (
        <div className="grid" style={{ gap: "1.2rem" }}>
          {shown.map((stage) => (
            <div key={stage.key}>
              {stage.grades
                .filter((grade) => !own || own.grade === grade.label)
                .map((grade) => (
                  <div key={grade.key} className="grid g2">
                    {grade.subjects.map((subject) => {
                      const style = subjectStyle(subject.subject);
                      return (
                        <section className="card" key={subject.subject} aria-label={subject.subject}>
                          <div className="card-head">
                            <span className="h-ic" style={{ background: style.soft, color: style.color }}>
                              <SubjectGlyph name={subject.subject} />
                            </span>
                            <div>
                              <h3>{subject.subject}</h3>
                              <p className="card-sub">
                                {grade.label} · {toArabicDigits(subject.books.length)} كتاب رسمي
                              </p>
                            </div>
                          </div>
                          <div className="rows">
                            {subject.books.map((book) => (
                              <div className="row-item" key={book.id}>
                                <span className="ric" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
                                  <DemoIcon name="book" />
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <b>{book.title}</b>
                                  <span className="sub">الكتاب المدرسي الرسمي للمادة</span>
                                </div>
                                <span className="end">
                                  <a href={book.url} target="_blank" rel="noopener noreferrer"
                                    className="mini-btn" style={{ textDecoration: "none" }}>
                                    معاينة
                                  </a>
                                </span>
                              </div>
                            ))}
                          </div>
                          <Link href="/student/ministry-practice" className="btn line sm"
                            style={{ marginTop: ".8rem", textDecoration: "none" }}>
                            تدريب أسئلة وزارة — {subject.subject}
                          </Link>
                        </section>
                      );
                    })}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
      <p className="small muted mt">{LIBRARY_SOURCE_NOTE}</p>
    </PageShell>
  );
}
