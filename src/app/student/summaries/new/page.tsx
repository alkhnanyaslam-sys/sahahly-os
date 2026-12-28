import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { personalizationFor } from "@/lib/student-personalization";
import StudentSections from "@/components/student/StudentSections";
import SummaryGeneratorForm, { type MaterialOption } from "@/components/student/SummaryGeneratorForm";

export const metadata: Metadata = { title: "ملخص جديد" };
export const dynamic = "force-dynamic";

export default async function NewSummaryPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  // مواد منهج الطالب بس (صفه وشعبته من خريطة المنهج)، زي ما الخادم
  // بيفرضها: مادة برّه منهجه مش بتظهر هنا وبتترفض 403 لو اتبعتت.
  const [personalization, materialsResult] = await Promise.all([
    personalizationFor(student.userId),
    admin
      .from("student_materials")
      .select("id, file_name, page_count, text_state")
      .eq("user_id", student.userId)
      .eq("text_state", "ok")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const subjects = personalization.subjects.map((item) => ({
    id: item.id,
    name: item.name,
  }));
  const materials: MaterialOption[] = ((materialsResult.data ?? []) as unknown as {
    id: string;
    file_name: string;
    page_count: number | null;
  }[]).map((row) => ({ id: row.id, file_name: row.file_name, page_count: row.page_count }));

  // مادة الطالب اللي اختارها وقت التسجيل لو من مواد منهجه، لا أول مادة.
  const own = student.subjectId ? subjects.find((item) => item.id === student.subjectId) : undefined;
  const defaultSubject = (own ?? subjects[0])?.name ?? "";

  return (
    <PageShell width="focus">
        <StudentSections variant="bar" />
      <div className="back-bar"><Link href="/student/summaries" className="back-link" style={{ textDecoration: "none" }}>رجوع لملخصاتي</Link></div>
      <div className="page-head"><div><h1>ملخص جديد <DemoIcon name="doc" /></h1><p>اختار مادة من مواد منهجك واكتب اسم الدرس بس، وهيتولّد فورًا. الملف أو النص اختياري لو عايز الملخص من مذكرتك أنت.</p></div></div>

      {!personalization.complete ? (
        <div className="empty"><div className="em"><DemoIcon name="doc" /></div><h3>كمّل بياناتك الدراسية الأول</h3><p>حدّد صفك وشعبتك عشان مواد منهجك تظهر لك وتعمل ملخصاتها.</p><Link href="/student/track" className="btn" style={{ textDecoration: "none" }}>استكمال البيانات</Link></div>
      ) : subjects.length === 0 ? (
        <div className="empty"><div className="em"><DemoIcon name="doc" /></div><h3>مفيش مواد متاحة دلوقتي</h3><p>جرّب تاني بعد شوية أو كلّم المدرس.</p></div>
      ) : (
        <SummaryGeneratorForm subjects={subjects} defaultSubject={defaultSubject} materials={materials} />
      )}
    </PageShell>
  );
}
