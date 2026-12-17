import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import LessonsManager, { type LessonRow } from "@/components/student/LessonsManager";
import PushToggle from "@/components/PushToggle";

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
      <section>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">دروسي في الأسبوع</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          سجّل دروسك وميعادها، وهيظهر لك تنبيه قبل الحصة بساعة وقبلها ١٠ دقايق.
        </p>
      </section>
      <PushToggle />
      <LessonsManager initialLessons={(lessons as LessonRow[]).sort((a, b) => a.weekday - b.weekday)} />
    </main>
  );
}
