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
          title="ورقة من بنك الأسئلة"
          subtitle="إنت بتختار: المادة، الدرس، نوع الأسئلة، العدد، والدرجة. المنصة بتجيب الأسئلة من البنك وتجمّع الورقة، ولو مش كفاية بتقول كده وتقترح توسيع البحث بدل ما تألّف سؤال. وكل إجابة في ورقة الإجابة مكتوب جنبها مصدرها: إجابة منشورة في أي كتاب، ولا إجابة رسمية من الوزارة."
        />
      </div>

      <BankPaper />
    </div>
  );
}
