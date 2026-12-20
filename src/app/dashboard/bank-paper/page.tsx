import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankPaper from "@/components/dashboard/BankPaper";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

export default async function BankPaperPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-6">
      <PageHeader
        title="ورقة من بنك الأسئلة"
        subtitle="اختار المادة والدرس وعدد الأسئلة والدرجة، والورقة تتجمّع من أسئلة موجودة في البنك. لو البنك مش كفاية، الورقة بتقول كده بدل ما تألّف سؤال. وكل إجابة في ورقة الإجابة مكتوب جنبها: رسمية ولا مستخرجة."
      />

      <BankPaper />
    </div>
  );
}
