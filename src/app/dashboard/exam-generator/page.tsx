import { ArrowLeft, BookOpen, Wrench } from "lucide-react";
import { IconTile, StatusPill } from "@/components/dashboard/TeacherUI";
import Link from "next/link";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import { AI_EXAM_GENERATOR } from "@/lib/feature-status";

export const dynamic = "force-dynamic";

/**
 * مولّد الامتحانات الموازية بالذكاء الاصطناعي.
 *
 * مقفول بقرار صاحب المنصة (20 ديسمبر 2026) لحد ما يتظبّط موديل أحسن.
 * الصفحة بتفضل موجودة وواضحة بدل ما تختفي: مدرس بيدوّر على المولّد لازم يعرف
 * إنه متوقف وليه، ويعرف البديل الشغال، مش يلاقي لينك ضايع.
 */
export default async function ExamGeneratorPage() {
  await requireFullAccess();
  await requirePermission("exam_generator.use");

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BookOpen}
        tone="amber"
        title="مولّد الامتحانات الموازية"
        subtitle="المولّد ده متوقف حاليًا. البديل الشغال هو «اعمل ورقة أسئلة»."
      />

      {AI_EXAM_GENERATOR.enabled ? null : (
        <section className="card max-w-3xl p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <IconTile icon={Wrench} tone="amber" size="lg" />
            <StatusPill tone="amber">تحت الصيانة — حالة حقيقية</StatusPill>
          </div>

          <h2 className="mt-3 text-lg font-extrabold leading-8 text-ink">
            توليد نماذج موازية من نص امتحان متوقف مؤقتًا
          </h2>

          <p className="mt-2 text-body leading-7 text-ink-muted">
            الصفحة دي كانت بتاخد نص امتحان أو صورته وتطلّع منه ٣ نماذج موازية (أ، ب، ج) بالذكاء
            الاصطناعي. مش هنشغّلها تاني قبل ما نركّب موديل يطلّع أسئلة على مستوى الورقة اللي بتوصل
            للطالب. لحد ساعتها أي طلب على المولّد بيرجع «تحت الصيانة».
          </p>

          <p className="mt-4 text-body leading-7 text-ink-muted">
            <strong className="text-ink">البديل الشغال: «اعمل ورقة أسئلة».</strong> بتختار المادة
            والدرس ونوع الأسئلة والعدد والدرجة، والأسئلة بتيجي من بنك الأسئلة بإجابتها ومصدرها، ولو
            العدد مش كفاية المنصة بتقول كده بدل ما تألّف سؤال.
          </p>

          <Link href="/dashboard/bank-paper" className="btn-primary mt-5">
            اعمل ورقة أسئلة
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
