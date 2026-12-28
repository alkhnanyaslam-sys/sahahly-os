import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";
import { canonicalSubject } from "@/config/subjects";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * «اعمل ورقة أسئلة» مفتوحة على مادة المدرس المختارة بس (قرار إسلام،
 * 29 ديسمبر 2026): نفس قفل مولّد الامتحانات بالظبط — المادة من جلسة
 * المدرس، ومفيش اختيار مادة تانية في الواجهة، والخادم بيرفض أي طلب
 * لمادة غيرها 403 في الورقة والعدّاد والجزئيات.
 */
export default async function BankPaperPage() {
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
          icon="doc"
          title="اعمل ورقة أسئلة"
          subtitle={
            subject
              ? `ورقة من بنك ${subject} بس — حدد الصف والنظام والشعبة والجزئية والمستوى، وكل سؤال بيعدّي بوابة تحقق قبل ما يظهر لك.`
              : "مادة المدرس مش مسجلة في حسابك، فالورقة مقفولة لحد ما تتسجل."
          }
        />
      </div>

      {subject ? (
        <BankPaper lockedSubject={subject} generatorMode buildLabel="ابنِ الورقة من البنك" />
      ) : null}
    </div>
  );
}
