import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import { canonicalSubject } from "@/config/subjects";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * مولّد الامتحانات من بنك الأسئلة (قرار إسلام، 28 ديسمبر 2026).
 *
 * المولّد شغال بنكيًا: مادة المدرس من جلسته بس، محددات صف/نظام/
 * شعبة/جزئية، وبوابة تحقق قبل ما أي سؤال يوصل عينه (مادة وصف ولغة
 * وجزئية مطابقة، إجابة واحدة، تفسير، مصدر موثّق غير تجاري وغير
 * محجوب في المولّد فقط). توليد الذكاء الاصطناعي الموازي من نص
 * امتحان لسه مقفول بقرار 20 ديسمبر — ده مسار تاني خالص ومساراته
 * بترجع 503 زي ما هي.
 */
export default async function ExamGeneratorPage() {
  await requireFullAccess();
  const auth = await requirePermission("exam_generator.use");
  const admin = createAdminClient();
  const { data: teacher } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", auth.teacherId)
    .maybeSingle<{ subject: string | null }>();
  const subject = canonicalSubject(teacher?.subject ?? "");

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          icon="book"
          title="مولّد الامتحانات"
          subtitle={
            subject
              ? `امتحان من بنك ${subject} بس — حدد الصف والنظام والشعبة والجزئية والمستوى، وكل سؤال بيعدّي بوابة تحقق قبل ما يظهر لك.`
              : "مادة المدرس مش مسجلة في حسابك، فالمولّد مقفول لحد ما تتسجل."
          }
        />
      </div>

      {subject ? <BankPaper lockedSubject={subject} generatorMode /> : null}
    </div>
  );
}
