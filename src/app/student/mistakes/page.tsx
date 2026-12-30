import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor, visibleMistakeIds } from "@/lib/student-plan";
import ReviewCard from "@/components/students/ReviewCard";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "أخطائي" };
export const dynamic = "force-dynamic";

/** أخطائي: نفس مراجعة الأخطاء المستحقة الحقيقية، في قسمها المستقل. */
export default async function StudentMistakesPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  // العدد المعروض من نفس مجموعة المراجعة المرئية لباقة الطالب
  // (المجانية آخر 10 أخطاء)، فالرقم ما يوعدش بأكتر من اللي هيتفتح.
  const plan = await studentPlanFor(student.userId);
  const visibleIds = await visibleMistakeIds(student.userId, plan);
  let countQuery = admin
    .from("student_mistakes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString())
    .abortSignal(AbortSignal.timeout(5000));
  if (visibleIds !== null) countQuery = countQuery.in("id", visibleIds);
  const { count } = visibleIds !== null && visibleIds.length === 0
    ? { count: 0 }
    : await countQuery;
  const due = count ?? 0;
  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="target" title="أخطائي"
        description="كل غلطة هنا فرصة — راجعها وحلّها تاني لحد ما تثبت." className="mt-5"
        actions={
          <Link href="/student/bank" className="btn sm teal" style={{ textDecoration: "none" }}>
            تدريب على أخطائي
          </Link>
        } />
      {due > 0 ? (
        <ReviewCard initialDue={due} />
      ) : (
        <EmptyState demoIcon="target" title="كل أخطائك متراجعة"
          description="أي سؤال تغلط فيه في كويز أو امتحان أو اختبار هيتحفظ هنا ويرجع لك في ميعاد مراجعته."
          action={<Link href="/student/quiz/new" className="btn" style={{ textDecoration: "none" }}>ابدأ كويز جديد</Link>} />
      )}
    </PageShell>
  );
}
