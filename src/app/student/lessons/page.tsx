import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { NotebookPen } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import LessonsManager, { type LessonRow } from "@/components/student/LessonsManager";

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

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader
        icon={NotebookPen}
        tone="teal"
        eyebrow="جدولك"
        title="دروسي في الأسبوع"
        description="سجّل دروسك وميعادها، وهيظهر لك تنبيه قبل الحصة بساعة وقبلها 10 دقايق."
        className="mt-5"
      />
      <LessonsManager initialLessons={(lessons as LessonRow[]).sort((a, b) => a.weekday - b.weekday)} />
    </PageShell>
  );
}
