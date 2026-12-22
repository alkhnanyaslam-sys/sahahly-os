import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import LessonsManager, { type LessonRow } from "@/components/student/LessonsManager";
import StudentBack from "@/components/student/StudentBack";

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
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:px-6">
      <div className="mb-3">
        <StudentBack fallback="/student" />
      </div>
      <section>
        <p className="eyebrow">جدولك</p>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">دروسي في الأسبوع</h1>
        <p className="mt-2 text-body leading-8 text-ink-soft">
          سجّل دروسك وميعادها، وهيظهر لك تنبيه قبل الحصة بساعة وقبلها 10 دقايق.
        </p>
      </section>
      <LessonsManager initialLessons={(lessons as LessonRow[]).sort((a, b) => a.weekday - b.weekday)} />
    </main>
  );
}
