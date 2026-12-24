import Link from "next/link";
import { ArrowLeft, Banknote, KeyRound, MessageCircle, Moon, Settings, UserRound } from "lucide-react";
import { AvatarInitials, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherWhatsAppSettings from "@/components/dashboard/TeacherWhatsAppSettings";
import AssistantsManager, { type AssistantRow } from "@/components/dashboard/AssistantsManager";
import TeacherSignOut from "@/components/dashboard/TeacherSignOut";
import ThemeToggle from "@/components/ThemeToggle";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import AccountPasswordForm from "@/components/AccountPasswordForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "الإعدادات" };

const ROLE_LABELS: Record<string, string> = {
  owner: "المدرس (صاحب الحساب)",
  admin: "مساعد - مدير",
  grader: "مساعد - مصحح",
  receptionist: "مساعد - استقبال",
};

/**
 * إعدادات المدرس (الديمو): بيانات الحساب، واتسابه الخاص بالطريقة 1،
 * رقم منصة منفصل للدعم والتفعيل، المساعدون وصلاحياتهم، المظهر والإتاحة،
 * والجلسة الدائمة مع خروج بتأكيد وتبديل حساب.
 */
export default async function SettingsPage() {
  const auth = await requirePermission("dashboard.view");
  const admin = createAdminClient();

  const [{ data: teacher }, assistantsResult] = await Promise.all([
    admin
      .from("teachers")
      .select("name, subject, phone")
      .eq("id", auth.teacherId)
      .maybeSingle<{ name: string | null; subject: string | null; phone: string | null }>(),
    auth.role === "owner"
      ? admin
          .from("assistants")
          .select("id, name, email, role, created_at")
          .eq("teacher_id", auth.teacherId)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] as AssistantRow[] }),
  ]);
  const assistants = (assistantsResult.data ?? []) as AssistantRow[];
  const displayName = teacher?.name ?? auth.name;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Settings}
        tone="navy"
        title="الإعدادات"
        subtitle="بيانات حسابك، واتسابك الخاص برقمه المنفصل، المساعدون وصلاحياتهم، والمظهر والجلسة."
      />

      <SectionCard title="بيانات الحساب" subtitle="البيانات اللي طلابك بيشوفوها عنك" icon={UserRound} tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <AvatarInitials name={displayName} className="size-12 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-ink">{displayName}</p>
            <p className="truncate text-sm text-ink-muted">{teacher?.subject ?? "مدرس على نظملي"}</p>
          </div>
          <StatusPill tone="blue">{ROLE_LABELS[auth.role] ?? auth.role}</StatusPill>
        </div>
        <dl className="space-y-3 border-t border-line pt-4 text-sm">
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
          {auth.email ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-ink-muted">إيميل الدخول</dt>
              <dd className="font-semibold text-ink" dir="ltr">
                {auth.email}
              </dd>
            </div>
          ) : null}
        </dl>
      </SectionCard>

      <SectionCard title="كلمة السر وجلستك" subtitle="عيّن كلمة سر أو غيّرها، وجلستك دائمة على جهازك" icon={KeyRound} tone="violet" bodyClassName="p-4 sm:p-5">
        <p className="mb-4 text-sm leading-7 text-ink-soft">
          ادخل ببريدك المسجل وكلمة السر، أو بحساب Google مع كود البريد. الخروج وتبديل
          الحساب من أسفل الإعدادات، وجلستك الحالية هتفضل شغالة على جهازك لحد ما تخرج.
        </p>
        <AccountPasswordForm email={auth.email} />
      </SectionCard>

      {auth.role === "owner" ? (
        <TeacherWhatsAppSettings teacherName={displayName} />
      ) : (
        <SectionCard title="واتساب المدرس — رقمي الخاص" icon={MessageCircle} tone="teal" bodyClassName="p-4 sm:p-5">
          <p className="text-sm leading-7 text-ink-soft">
            رقم واتساب المدرس بيتربط ويتغيّر من حساب المدرس نفسه بس — حسابك الحالي مساعد، فالإعداد ده مقفول عليك.
            الرسائل الجاهزة بتتفتح في واتساب المدرس وهو اللي يبعتها بنفسه، واحدًا تلو الآخر.
          </p>
        </SectionCard>
      )}

      <SectionCard
        title="رقم المنصة للدعم والتفعيل"
        subtitle="منفصل تمامًا عن رقم واتسابك الخاص"
        icon={MessageCircle}
        tone="amber"
        bodyClassName="space-y-3 p-4 sm:p-5"
      >
        <p className="text-sm leading-7 text-ink-soft">
          تفعيل اشتراكك ودعم المنصة على رقم{" "}
          <strong className="tabular-nums text-ink" dir="ltr">
            01016295024
          </strong>{" "}
          بس. نتائج طلابك وتقاريرهم وغيابهم بتروح من رقمك إنت، ومش بتتبعت من رقم المنصة أبدًا.
        </p>
        <a
          href="https://wa.me/201016295024?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%D8%8C%20%D8%A3%D9%86%D8%A7%20%D9%85%D8%AF%D8%B1%D8%B3%20%D8%B9%D9%84%D9%89%20%D9%86%D8%B8%D9%85%D9%84%D9%8A%20%D9%88%D9%85%D8%AD%D8%AA%D8%A7%D8%AC%20%D9%85%D8%B3%D8%A7%D8%B9%D8%AF%D8%A9."
          target="_blank"
          rel="noopener noreferrer"
          className="btn-teal px-4"
        >
          <MessageCircle size={16} aria-hidden="true" />
          كلّم دعم المنصة على واتساب
        </a>
      </SectionCard>

      {auth.role === "owner" ? <AssistantsManager assistants={assistants} /> : null}

      <SectionCard title="تحصيل الاشتراك" subtitle="كاش أو تحويل بإثبات، والتسجيل من المنصة" icon={Banknote} tone="violet" bodyClassName="space-y-3 p-4 sm:p-5">
        <p className="text-sm leading-7 text-ink-soft">
          اشتراك الطالب بيتحصّل كاش في الإيد وبيتسجل من قسم الطلاب، أو بطلب دفع وتحويل وإثبات
          بتراجعه بنفسك. الإيصالات وطلبات الدفع وبيانات التحويل كلها في المدفوعات والإيصالات.
        </p>
        <Link href="/dashboard/payments" className="link-quiet min-h-11">
          افتح المدفوعات والإيصالات
          <ArrowLeft size={15} aria-hidden="true" />
        </Link>
      </SectionCard>

      <SectionCard title="المظهر والإتاحة" subtitle="ليلي كامل وإعدادات إتاحة محفوظة على جهازك" icon={Moon} tone="blue" bodyClassName="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle />
          <AccessibilitySettings hideLabel={false} />
        </div>
        <p className="text-sm leading-7 text-ink-muted">
          الوضع الليلي بيقلب اللوحة كلها، وإعدادات الإتاحة بتتحكم في حجم الخط والتباين وتقليل
          الحركة وبتتطبق على كل شاشات نظملي.
        </p>
      </SectionCard>

      <TeacherSignOut userName={auth.name} />
    </div>
  );
}
