import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import {
  NO_SUBJECT_MESSAGE,
  lockedSubjectForTeacherPage,
} from "@/lib/teacher-subject-lock";

export const dynamic = "force-dynamic";

/**
 * مولّد الامتحانات من بنك الأسئلة (قرار إسلام، 28 ديسمبر 2026).
 *
 * المولّد شغال بنكيًا: مادة المدرس من حسابه بس (قاعدة إسلام:
 * «مدرس اختار مادة مفيش غير المادة دي بس جوه»)، محددات صف/نظام/
 * شعبة وجزئيات منهجية نظيفة اختيارها متعدد ومدمج أو نص حر بيتطابق
 * مع جزئيات مادته فقط، وبوابة تحقق قبل ما أي سؤال يوصل عينه (مادة
 * وصف ولغة وجزئية مطابقة، إجابة واحدة، تفسير، مصدر موثّق غير
 * تجاري وغير محجوب في المولّد فقط). توليد الذكاء الاصطناعي الموازي من نص
 * امتحان لسه مقفول بقرار 20 ديسمبر — ده مسار تاني خالص ومساراته
 * بترجع 503 زي ما هي.
 */
export default async function ExamGeneratorPage() {
  await requireFullAccess();
  const auth = await requirePermission("exam_generator.use");
  const subject = await lockedSubjectForTeacherPage(auth.teacherId);

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
          icon="book"
          title="مولّد الامتحانات"
          subtitle={
            subject
              ? `امتحان من بنك ${subject} بس — حدد الصف والنظام والشعبة والجزئية والمستوى، وكل سؤال بيعدّي بوابة تحقق قبل ما يظهر لك.`
              : NO_SUBJECT_MESSAGE
          }
        />
      </div>

      {subject ? <BankPaper lockedSubject={subject} generatorMode /> : null}
    </div>
  );
}
