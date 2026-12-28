import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankBrowser from "@/components/dashboard/BankBrowser";
import BankEntry from "@/components/dashboard/BankEntry";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";
export const metadata = { title: "إدخال أسئلة يدوي" };

/**
 * إدخال أسئلة يدوي (الديمو): المدرس يكتب سؤاله بإجابته ومصدرها فيتحفظ في
 * البنك، وتحت نموذج الإدخال تصفح البنك نفسه اللي بتتجمع منه الأوراق.
 */
export default async function BankEntryPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-5">
      <PageHeader
        icon="pen"
        title="إدخال أسئلة يدوي"
        subtitle="ضيف سؤالك بنفسك — بيتحفظ باسمك وبانتظار المراجعة قبل النشر العام، وتقدر تستخدمه في ورقتك فورًا."
        actions={
          <Link href="/dashboard/bank-paper" className="nz-btn nz-sm px-4">
            <DemoIcon name="doc" size={16} aria-hidden="true" />
            اعمل ورقة أسئلة
            <DemoIcon name="arrow" size={15} aria-hidden="true" />
          </Link>
        }
      />

      <BankEntry />

      <BankBrowser />
    </div>
  );
}
