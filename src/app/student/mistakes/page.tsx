import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { dueReviewSentence } from "@/lib/utils";
import ReviewCard from "@/components/students/ReviewCard";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "أخطائي" };
export const dynamic = "force-dynamic";

/** أخطائي: نفس مراجعة الأخطاء المستحقة الحقيقية، في قسمها المستقل. */
export default async function StudentMistakesPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const { count } = await admin
    .from("student_mistakes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString())
    .abortSignal(AbortSignal.timeout(5000));
  const due = count ?? 0;
  return (
    <PageShell width="focus">
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={TriangleAlert} tone="violet" title="أخطائي"
        description={due > 0 ? dueReviewSentence(due) : "مفيش أخطاء مستحقة للمراجعة دلوقتي."} className="mt-5" />
      <div className="mt-5">
        {due > 0 ? <ReviewCard initialDue={due} /> : (
          <EmptyState icon={TriangleAlert} tone="teal" title="كل أخطائك متراجعة"
            description="أي سؤال تغلط فيه في كويز جاي هيتحفظ هنا ويرجع لك في ميعاد مراجعته."
            action={<Link href="/student/quiz/new" className="btn-primary mt-2 px-5">ابدأ كويز جديد</Link>} />
        )}
      </div>
    </PageShell>
  );
}
