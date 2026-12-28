import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { EmptyState } from "@/components/dashboard/TeacherUI";

/**
 * حالة منع قفل المادة في صفحة خادمية: الرابط طالب مادة/لغة غير مادة
 * المدرس المسجلة، فالقسم ما يعرضش أي بيانات ولا اسم المادة التانية،
 * ويرجع المدرس للقسم نفسه على مادته. طلبات الـAPI نفسها بتاخد 403.
 */
export default function TeacherSubjectLockNotice({
  title,
  message,
  backHref,
}: {
  title: string;
  message: string;
  backHref: string;
}) {
  return (
    <div className="space-y-5">
      <PageHeader icon="lock" title={title} subtitle="القسم ده بيشتغل على مادتك المسجلة بس." />
      <section className="nz-tcard">
        <EmptyState
          icon="lock"
          tone="amber"
          title="المادة المطلوبة مش مادتك"
          body={message}
          action={
            <Link href={backHref} className="nz-btn nz-sm px-4">
              ارجع للقسم على مادتك
            </Link>
          }
        />
      </section>
    </div>
  );
}
