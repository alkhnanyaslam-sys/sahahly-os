import { FileText } from "lucide-react";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

export default async function BankPaperPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-5">
      <div className="no-print">
        <PageHeader
        icon={FileText}
        tone="blue"
          title="اعمل ورقة أسئلة"
          subtitle="اختار من بنك الأسئلة واطبع ورقة جاهزة لمجموعتك."
        />
      </div>

      <BankPaper />
    </div>
  );
}
