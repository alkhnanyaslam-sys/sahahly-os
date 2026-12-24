import { Banknote, KeyRound, MessageCircle, Settings, UserRound } from "lucide-react";
import { AvatarInitials, SectionCard } from "@/components/dashboard/TeacherUI";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherWhatsAppSettings from "@/components/dashboard/TeacherWhatsAppSettings";
import AccountPasswordForm from "@/components/AccountPasswordForm";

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
    <div className="space-y-5">
      <PageHeader
        icon={Settings}
        tone="navy"
        title="الإعدادات"
        subtitle="بيانات حسابك، واتسابك الخاص برقمه المنفصل، وطريقة تحصيل الاشتراك."
      />

      <SectionCard title="بيانات الحساب" subtitle="البيانات اللي طلابك بيشوفوها عنك" icon={UserRound} tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <AvatarInitials name={teacher?.name ?? auth.name} className="size-12 text-sm" />
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold text-ink">{teacher?.name ?? auth.name}</p>
            <p className="truncate text-sm text-ink-muted">{teacher?.subject ?? "مدرس على نظملي"}</p>
          </div>
        </div>
        <dl className="space-y-3 border-t border-line pt-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-ink-muted">البريد المسجل</dt>
            <dd className="font-semibold text-ink" dir="ltr">{auth.email ?? "—"}</dd>
          </div>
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
      </SectionCard>

      <SectionCard title="كلمة السر وجلستك" subtitle="عيّن كلمة سر أو غيّرها، وجلستك دائمة على جهازك" icon={KeyRound} tone="violet" bodyClassName="p-4 sm:p-5">
        <p className="mb-4 text-sm leading-7 text-ink-soft">
          ادخل ببريدك المسجل وكلمة السر، أو بحساب Google مع كود البريد. الخروج وتبديل
          الحساب من الشريط الجانبي، وجلستك الحالية هتفضل شغالة على جهازك لحد ما تخرج.
        </p>
        <AccountPasswordForm email={auth.email} />
      </SectionCard>

      {auth.role === "owner" ? (
        <TeacherWhatsAppSettings teacherName={teacher?.name ?? auth.name} />
      ) : (
        <SectionCard title="واتساب المدرس — رقمي الخاص" icon={MessageCircle} tone="teal" bodyClassName="p-4 sm:p-5">
          <p className="text-sm leading-7 text-ink-soft">
            رقم واتساب المدرس بيتربط ويتغيّر من حساب المدرس نفسه بس — حسابك الحالي مساعد، فالإعداد ده مقفول عليك.
          </p>
        </SectionCard>
      )}

      <SectionCard title="تحصيل الاشتراك" subtitle="كاش في الإيد، والتسجيل من المنصة" icon={Banknote} tone="violet" bodyClassName="p-4 sm:p-5">
        <p className="text-sm leading-7 text-ink-soft">
          الاشتراك بيتحصّل كاش في الإيد. بعد ما تستلم الفلوس من الطالب، سجّلها من صفحة الطلاب أو من
          صفحة المدفوعات، والسجل بيظهر في تقارير الشهر. مفيش رقم تحويل ولا رفع إثبات على المنصة.
        </p>
      </SectionCard>
    </div>
  );
}
