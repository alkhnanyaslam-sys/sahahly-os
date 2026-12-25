import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { NotebookPen } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import LessonsManager, { type LessonRow } from "@/components/student/LessonsManager";
import { personalizationFor } from "@/lib/student-personalization";
import { SubjectCard, SubjectMapNote } from "@/components/student/DemoBodies";
import DemoIcon from "@/components/student/DemoIcon";

export const metadata: Metadata = { title: "دروسي" };
export const dynamic = "force-dynamic";

/** أسبوع الطالب: دروسه باليوم والوقت، وبيضيف ويحذف بنفسه. */
export default async function StudentLessonsPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data: studentRow } = await admin
    .from("students")
    .select("id")
    .eq("portal_user_id", student.userId)
    .maybeSingle<{ id: string }>();

  const lessons = studentRow
    ? ((await (
        admin.from("student_lessons") as unknown as {
          select: (columns: string) => {
            eq: (column: string, value: string) => {
              order: (column: string, options: { ascending: boolean }) => Promise<{ data: unknown[] | null }>;
            };
          };
        }
      )
        .select("id, subject, teacher_name, place, weekday, starts_at, duration_minutes")
        .eq("student_id", studentRow.id)
        .order("starts_at", { ascending: true })).data ?? [])
    : [];

  const personalization = await personalizationFor(student.userId).catch(() => null);
  const subjects = personalization?.subjects.map((s) => s.name) ?? [];

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
        icon={NotebookPen} demoIcon="play"
        tone="teal"
        eyebrow="جدولك"
        title="دروسي"
        description="كل دروس موادك مرتبة بالفصول — ابدأ من مكان ما وقفت."
        className="mt-5"
      />
      {subjects.length ? (
        <div className="grid g3">
          {subjects.map((name) => (
            <SubjectCard
              key={name}
              name={name}
              href="/student/bank"
              metaLeft="دروس المادة وتدريبها"
              pill={<>افتح الدروس <DemoIcon name="arrow" /></>}
            />
          ))}
        </div>
      ) : null}
      <SubjectMapNote gradeName={personalization?.gradeName} trackName={personalization?.trackName} />
      <div className="sec-title">
        <div>
          <h2>جدول دروسك</h2>
          <p className="small muted">مواعيد دروسك عند مدرسينك، باليوم والوقت.</p>
        </div>
      </div>
      <LessonsManager initialLessons={(lessons as LessonRow[]).sort((a, b) => a.weekday - b.weekday)} />
    </PageShell>
  );
}
