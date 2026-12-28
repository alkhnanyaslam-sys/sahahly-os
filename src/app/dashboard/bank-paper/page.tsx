import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";
import {
  NO_SUBJECT_MESSAGE,
  lockedSubjectForTeacherPage,
} from "@/lib/teacher-subject-lock";

export const dynamic = "force-dynamic";

/**
 * ورقة أسئلة من بنك مادة المدرس بس (قاعدة إسلام: «مدرس اختار مادة
 * مفيش غير المادة دي بس جوه»). المادة من حسابه، ومفيش مادة تانية
 * بتظهر، ولو مادته مش مسجلة الورقة مقفولة لحد ما تتسجل.
 */
export default async function BankPaperPage() {
  await requireFullAccess();
  const auth = await requirePermission("exam_generator.use");
  const subject = await lockedSubjectForTeacherPage(auth.teacherId);

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          icon="doc"
          title="اعمل ورقة أسئلة"
          subtitle={
            subject
              ? `ورقة من بنك ${subject} بس — حدد الصف والنظام والشعبة والجزئيات، أو اكتب عاوز الاختبار على إيه بالظبط.`
              : NO_SUBJECT_MESSAGE
          }
        />
      </div>

      {subject ? <BankPaper lockedSubject={subject} /> : null}
    </div>
  );
}
