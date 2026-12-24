import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpenCheck } from "lucide-react";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";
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
    <PageShell width="focus">
        <StudentSections variant="bar" />
      <p>
        <Link
          href="/student/summaries"
          className="btn-secondary px-3 text-sm"
        >
          <ArrowRight size={16} aria-hidden="true" />
          العودة لملخصاتي
        </Link>
      </p>

      <PageHeader icon={BookOpenCheck} tone="violet" title="ملخص جديد" description="اختار المادة، ومن إيه الملخص، وتحبه إزاي. لو عندك ملف للمادة، الملخص منه بيبقى أدق من ملخص عام." className="mt-5" />

      {subjects.length === 0 ? (
        <EmptyState icon={BookOpenCheck} tone="violet" className="mt-4" title="مفيش مواد متاحة دلوقتي" description="جرّب تاني بعد شوية أو كلّم المدرس." />
      ) : (
        <SummaryGeneratorForm subjects={subjects} defaultSubject={defaultSubject} materials={materials} />
      )}
    </PageShell>
  );
}
