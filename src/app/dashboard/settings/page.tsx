import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherWhatsAppSettings from "@/components/dashboard/TeacherWhatsAppSettings";

export const dynamic = "force-dynamic";

/**
 * إعدادات المدرس: مفيش رقم تحويل ولا محفظة هنا.
 * الاشتراك بيتحصّل كاش في الإيد، والمدرس بيسجّل الدفعة بنفسه من صفحة الطلاب،
 * فمفيش أي بيانات تحويل بتتخزن أو بتتعرض للطالب.
 */
export default async function SettingsPage() {
  const auth = await requirePermission("payments.manage");
  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("name, subject, phone")
    .eq("id", auth.teacherId)
    .maybeSingle<{ name: string | null; subject: string | null; phone: string | null }>();

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإعدادات"
        subtitle="بيانات حسابك، وطريقة تحصيل الاشتراك."
      />

      <section className="card px-5 py-5">
        <h2 className="text-lg font-bold text-ink">بيانات الحساب</h2>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-ink-muted">الاسم</dt>
            <dd className="font-semibold text-ink">{teacher?.name ?? "—"}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-ink-muted">المادة</dt>
            <dd className="font-semibold text-ink">{teacher?.subject ?? "—"}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-ink-muted">رقم الهاتف</dt>
            <dd className="font-semibold text-ink" dir="ltr">
              {teacher?.phone ?? "—"}
            </dd>
          </div>
        </dl>
      </section>

      {auth.role === "owner" ? (
        <TeacherWhatsAppSettings teacherName={teacher?.name ?? auth.name} />
      ) : (
        <section className="card px-5 py-5">
          <h2 className="text-lg font-bold text-ink">واتساب المدرس — رقمي الخاص</h2>
          <p className="mt-2 text-sm leading-7 text-ink-soft">
            رقم واتساب المدرس بيتربط ويتغيّر من حساب المدرس نفسه بس.
          </p>
        </section>
      )}

      <section className="card px-5 py-5">
        <h2 className="text-lg font-bold text-ink">تحصيل الاشتراك</h2>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          الاشتراك بيتحصّل كاش في الإيد. بعد ما تستلم الفلوس من الطالب، سجّلها من صفحة الطلاب أو من
          صفحة المدفوعات، والسجل بيظهر في تقارير الشهر. مفيش رقم تحويل ولا رفع إثبات على المنصة.
        </p>
      </section>
    </div>
  );
}
