import { requireFullAccess, requirePermission } from "@/lib/auth";
import BankEntry from "@/components/dashboard/BankEntry";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

export default async function BankEntryPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-6">
      <PageHeader
        title="أضف سؤال للبنك"
        subtitle="اكتب السؤال وإجابته ودرجته. وقل بنفسك هل الإجابة رسمية من الوزارة ولا مستخرجة، لأن الوسم على ورقة الإجابة المطبوعة بيتحدد من كلامك ده."
      />

      <section className="card p-5">
        <BankEntry />
      </section>
    </div>
  );
}
