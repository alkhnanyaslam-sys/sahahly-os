import { requireFullAccess, requirePermission } from "@/lib/auth";
import ExamGenerator from "@/components/dashboard/ExamGenerator";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

export default async function ExamGeneratorPage() {
  await requireFullAccess();
  const auth = await requirePermission("exam_generator.use");

  return (
    <div className="space-y-6">
      <PageHeader
        title="مولّد الامتحانات الموازية"
        subtitle="ضع نص امتحان أو صورته لتحصل على 3 نماذج موازية (أ، ب، ج) بأرقام وصياغة مختلفة مع نماذج الإجابة جاهزة للطباعة."
      />

      <ExamGenerator teacherId={auth.teacherId} />
    </div>
  );
}
