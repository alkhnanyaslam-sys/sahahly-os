import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankBrowser from "@/components/dashboard/BankBrowser";
import BankEntry from "@/components/dashboard/BankEntry";
import PageHeader from "@/components/dashboard/PageHeader";
import {
  NO_SUBJECT_MESSAGE,
  lockedSubjectForTeacherPage,
} from "@/lib/teacher-subject-lock";

export const dynamic = "force-dynamic";
export const metadata = { title: "إدخال أسئلة يدوي" };

/**
 * إدخال أسئلة يدوي: المدرس يكتب سؤاله بإجابته فيتحفظ في بنك مادته
 * بس (قاعدة إسلام: «مدرس اختار مادة مفيش غير المادة دي بس جوه»)،
 * وتحت نموذج الإدخال تصفح بنك مادته نفسه اللي بتتجمع منه الأوراق.
 * مفيش مادة تانية بتظهر، ولو مادته مش مسجلة البنك مقفول.
 */
export default async function BankEntryPage() {
  await requireFullAccess();
  const auth = await requirePermission("exam_generator.use");
  const subject = await lockedSubjectForTeacherPage(auth.teacherId);

  return (
    <div className="space-y-5">
      <PageHeader
        icon="pen"
        title="إدخال أسئلة يدوي"
        subtitle={
          subject
            ? `ضيف سؤالك في مادتك ${subject} بس — بيتحفظ باسمك وبانتظار المراجعة قبل النشر العام، وتقدر تستخدمه في ورقتك فورًا.`
            : NO_SUBJECT_MESSAGE
        }
        actions={
          <Link href="/dashboard/bank-paper" className="nz-btn nz-sm px-4">
            <DemoIcon name="doc" size={16} aria-hidden="true" />
            اعمل ورقة أسئلة
            <DemoIcon name="arrow" size={15} aria-hidden="true" />
          </Link>
        }
      />

      {subject ? (
        <>
          <BankEntry lockedSubject={subject} />

          <BankBrowser lockedSubject={subject} />
        </>
      ) : null}
    </div>
  );
}
