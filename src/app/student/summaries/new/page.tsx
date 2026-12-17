import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import StudentSections from "@/components/student/StudentSections";
import SummaryGeneratorForm, { type MaterialOption } from "@/components/student/SummaryGeneratorForm";

export const metadata: Metadata = { title: "ملخص جديد" };
export const dynamic = "force-dynamic";

export default async function NewSummaryPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const [subjectsResult, materialsResult] = await Promise.all([
    admin
      .from("subjects")
      .select("id, name")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    admin
      .from("student_materials")
      .select("id, file_name, page_count, text_state")
      .eq("user_id", student.userId)
      .eq("text_state", "ok")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const subjects = (subjectsResult.data ?? []) as { id: string; name: string }[];
  const materials: MaterialOption[] = ((materialsResult.data ?? []) as unknown as {
    id: string;
    file_name: string;
    page_count: number | null;
  }[]).map((row) => ({ id: row.id, file_name: row.file_name, page_count: row.page_count }));

  // مادة الطالب اللي اختارها وقت التسجيل، لا أول مادة في القائمة.
  const own = student.subjectId ? subjects.find((item) => item.id === student.subjectId) : undefined;
  const defaultSubject = (own ?? subjects[0])?.name ?? "";

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6 lg:max-w-3xl">
      <p>
        <Link
          href="/student/summaries"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-sky-600"
        >
          <ArrowRight size={16} aria-hidden="true" />
          العودة لملخصاتي
        </Link>
      </p>

      <div className="mt-4">
        <StudentSections variant="bar" />
      </div>

      <h1 className="mt-5 text-2xl font-bold text-ink">ملخص جديد</h1>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        اختار المادة، ومن إيه الملخص، وتحبه إزاي. لو عندك ملف للمادة، الملخص منه بيبقى أدق من ملخص عام.
      </p>

      {subjects.length === 0 ? (
        <p className="card mt-4 p-6 text-sm text-ink-soft">
          مفيش مواد متاحة دلوقتي. جرّب تاني بعد شوية أو كلّم المدرس.
        </p>
      ) : (
        <SummaryGeneratorForm subjects={subjects} defaultSubject={defaultSubject} materials={materials} />
      )}
    </main>
  );
}
