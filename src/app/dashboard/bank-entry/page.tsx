import Link from "next/link";
import { ArrowLeft, FileText, PenLine } from "lucide-react";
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
        icon={PenLine}
        tone="violet"
        title="إدخال أسئلة يدوي"
        subtitle="اكتب سؤالك بإجابته ومصدرها وهيتحفظ في البنك، وبعدها اعمل منه ورقة أسئلة. وتحت نموذج الإدخال تقدر تتصفح أسئلة البنك بإجاباتها ومصدرها وتضيّق بالدرس ونوع السؤال."
        actions={
          <Link href="/dashboard/bank-paper" className="btn-primary px-4">
            <FileText size={16} aria-hidden="true" />
            اعمل ورقة أسئلة
            <ArrowLeft size={15} aria-hidden="true" />
          </Link>
        }
      />

      <BankEntry />

      <BankBrowser />
    </div>
  );
}
