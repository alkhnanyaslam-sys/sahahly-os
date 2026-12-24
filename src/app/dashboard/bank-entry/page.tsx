import { LibraryBig } from "lucide-react";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankBrowser from "@/components/dashboard/BankBrowser";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

export default async function BankEntryPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LibraryBig}
        tone="violet"
        title="بنك الأسئلة"
        subtitle="الأسئلة اللي المنصة هتجمّع منها الأوراق، بإجاباتها ومصدرها. بتضيّق بالدرس ونوع السؤال، ومفيش إدخال هنا: إنت بتختار والمنصة بتجيب."
      />

      <BankBrowser />
    </div>
  );
}
