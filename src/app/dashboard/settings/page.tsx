import Link from "next/link";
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
import KpiCard from "@/components/dashboard/KpiCard";
import type { TeacherTone } from "@/components/dashboard/TeacherUI";
import { ensureTeacherCode, teacherGrowthStats, teacherPromoTerms } from "@/lib/growth-server";
import { billingPlans } from "@/lib/billing-server";
import { conversionPercent, PROMO_SENTENCE } from "@/lib/growth";
import { SUPPORT_PHONE_DISPLAY, WHATSAPP_NUMBER } from "@/lib/wa-link";
import { formatEGP } from "@/lib/utils";
import TeacherGrowthClient from "@/components/growth/TeacherGrowthClient";
import InstallApp from "@/components/InstallApp";
import TeacherSettingsSwitches from "@/components/dashboard/TeacherSettingsSwitches";
import DemoIcon from "@/components/dashboard/DemoIcon";
import PushOptIn from "@/components/PushOptIn";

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
  const [promoCode, growthStats] =
    auth.role === "owner"
      ? await Promise.all([ensureTeacherCode(auth.teacherId), teacherGrowthStats(auth.teacherId)])
      : [null, null];
  const promoTerms =
    auth.role === "owner"
      ? await teacherPromoTerms(auth.teacherId, (await billingPlans("student")).plans)
      : [];
  const growthCards = growthStats
    ? [
        { label: "طالب سجل من رابطك", value: String(growthStats.attributed), icon: "users", tone: "blue" as TeacherTone },
        { label: "طلب اشتراك بكودك", value: String(growthStats.requests), icon: "userPlus", tone: "teal" as TeacherTone },
        { label: "اشتراك مدفوع ومعتمد", value: String(growthStats.paid), icon: "badgePercent", tone: "violet" as TeacherTone },
        { label: "تحويل مسجل ← مدفوع", icon: "percent", tone: "amber" as TeacherTone, value: `${conversionPercent(growthStats.paid, growthStats.attributed)}%` },
        { label: "إيراد طلابك المدفوع", value: formatEGP(growthStats.revenue), icon: "coin", tone: "blue" as TeacherTone },
        { label: "عمولة مؤجلة لسه ما استحققتش", value: formatEGP(growthStats.commissionPending), icon: "clock", tone: "amber" as TeacherTone },
        { label: "عمولة مستحقة قابلة للصرف", value: formatEGP(growthStats.commissionPayable), icon: "receipt", tone: "teal" as TeacherTone },
        { label: "عمولة معتمدة", value: formatEGP(growthStats.commissionApproved), icon: "receipt", tone: "teal" as TeacherTone },
        { label: "عمولة اتصرفت", value: formatEGP(growthStats.commissionPaid), icon: "coins", tone: "violet" as TeacherTone },
        { label: "عمولة ملغاة قبل صرفها", value: formatEGP(growthStats.commissionCancelled), icon: "receipt", tone: "danger" as TeacherTone },
      ]
    : [];

  return (
    <div className="space-y-5">
      <PageHeader icon="gear" title="الإعدادات" subtitle="تحكم في حسابك وتنبيهاتك." />

      {/* ترتيب الديمو: حسابي والأمان، جلسة الجهاز والتثبيت، واتساب المدرس،
          مفاتيح الإعدادات، بيانات الحساب، ثم البرومو وبقية الأقسام الحقيقية. */}
      <section className="nz-tcard" style={{ marginBottom: "1rem" }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: ".45rem" }}>
          <DemoIcon name="shield" size={20} /> حسابي والأمان
        </h3>
        <div className="nz-x-acct" style={{ marginTop: ".7rem" }}>
          <span className="nz-pill2 green">✓ بريد موثق</span>
          {auth.email ? <span className="em">{auth.email}</span> : null}
          <span className="nz-pill2 blue">الدخول: البريد وكلمة السر أو جوجل</span>
        </div>
        <p className="nz-card-sub" style={{ margin: ".6rem 0" }}>
          ده البريد اللي سجلت بيه، وبيوصلك عليه كود التحقق. عيّن كلمة سر أو غيّرها من هنا.
        </p>
        <AccountPasswordForm email={auth.email} />
        <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: ".8rem" }}>
          <ThemeToggle variant="demo" />
        </div>
      </section>

      <section className="nz-y-session">
        <h3>
          <DemoIcon name="shield" size={20} /> جلسة محفوظة على الجهاز ده
        </h3>
        <p className="nz-card-sub" style={{ marginTop: ".4rem" }}>
          مسجل كـ<b>مدرس</b> — {displayName}
          {auth.email ? <> • <b dir="ltr">{auth.email}</b></> : null}
          <br />
          لما تقفل وتفتح تاني هتدخل مباشرة للوحتك من غير إعادة إدخال بياناتك. الجلسة الآمنة من
          السيرفر، والخروج وتبديل الحساب من أسفل الإعدادات.
        </p>
        <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: ".8rem" }}>
          <InstallApp variant="ghost" label="ثبّت نظملي على الشاشة الرئيسية" />
          <a href="#sign-out" className="nz-ghost-btn">تبديل حساب</a>
          <a href="#sign-out" className="nz-ghost-btn">تسجيل خروج</a>
        </div>
      </section>



      <div id="whatsapp" />
      {auth.role === "owner" ? (
        <TeacherWhatsAppSettings teacherName={displayName} />
      ) : (
        <SectionCard title="واتساب المدرس — رقمي الخاص" icon="message" tone="teal" bodyClassName="p-4 sm:p-5">
          <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
            رقم واتساب المدرس بيتربط ويتغيّر من حساب المدرس نفسه بس — حسابك الحالي مساعد، فالإعداد ده مقفول عليك.
            الرسائل الجاهزة بتتفتح في واتساب المدرس وهو اللي يبعتها بنفسه، واحدًا تلو الآخر.
          </p>
        </SectionCard>
      )}

      <SectionCard
        title="رقم المنصة للدعم والتفعيل"
        subtitle="منفصل تمامًا عن رقم واتسابك الخاص"
        icon="message"
        tone="amber"
        bodyClassName="space-y-3 p-4 sm:p-5"
      >
        <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
          تفعيل اشتراكك ودعم المنصة على رقم{" "}
          <strong className="tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]" dir="ltr">
            {SUPPORT_PHONE_DISPLAY}
          </strong>{" "}
          بس. نتائج طلابك وتقاريرهم وغيابهم بتروح من رقمك إنت، ومش بتتبعت من رقم المنصة أبدًا.
        </p>
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%D8%8C%20%D8%A3%D9%86%D8%A7%20%D9%85%D8%AF%D8%B1%D8%B3%20%D8%B9%D9%84%D9%89%20%D9%86%D8%B8%D9%85%D9%84%D9%8A%20%D9%88%D9%85%D8%AD%D8%AA%D8%A7%D8%AC%20%D9%85%D8%B3%D8%A7%D8%B9%D8%AF%D8%A9.`}
          target="_blank"
          rel="noopener noreferrer"
          className="nz-btn nz-teal nz-sm px-4"
        >
          <DemoIcon name="send" size={16} />
          كلّم دعم المنصة على واتساب
        </a>
      </SectionCard>

      <TeacherSettingsSwitches />
      <PushOptIn />

      <SectionCard title="بيانات الحساب" subtitle="البيانات اللي طلابك بيشوفوها عنك" icon="user" tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <AvatarInitials name={displayName} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{displayName}</p>
            <p className="truncate text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">{teacher?.subject ?? "مدرس على نظملي"}</p>
          </div>
          <StatusPill tone="blue">{ROLE_LABELS[auth.role] ?? auth.role}</StatusPill>
        </div>
        <dl className="space-y-3 border-t border-[light-dark(#e2e8f4,#263453)] pt-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[light-dark(#5d6d8c,#a9b8d2)]">الاسم</dt>
            <dd className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{teacher?.name ?? "—"}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[light-dark(#5d6d8c,#a9b8d2)]">المادة</dt>
            <dd className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">{teacher?.subject ?? "—"}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[light-dark(#5d6d8c,#a9b8d2)]">رقم الهاتف</dt>
            <dd className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]" dir="ltr">
              {teacher?.phone ?? "—"}
            </dd>
          </div>
          {auth.email ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[light-dark(#5d6d8c,#a9b8d2)]">إيميل الدخول</dt>
              <dd className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]" dir="ltr">
                {auth.email}
              </dd>
            </div>
          ) : null}
        </dl>
      </SectionCard>

      {auth.role === "owner" ? (
        <section id="promo" aria-label="البرومو كود الخاص بيك وعمولاتك" className="space-y-4">
          {promoCode ? (
            <TeacherGrowthClient
              code={promoCode.code}
              teacherName={displayName}
              terms={promoTerms}
              isActive={promoCode.is_active}
            />
          ) : (
            <SectionCard title="كودك ورابط طلابك" icon="chart" tone="teal" bodyClassName="p-4 sm:p-5">
              <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
                كودك الخاص لسه بيجهز لحسابك. حدّث الصفحة بعد شوية، ولو فضل مش ظاهر كلّم
                دعم المنصة على واتساب.
              </p>
            </SectionCard>
          )}
          {growthCards.length ? (
            <section aria-label="مؤشرات البرومو والعمولات" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {growthCards.map((card) => (
                <KpiCard key={card.label} icon={card.icon} tone={card.tone} label={card.label} value={card.value} />
              ))}
            </section>
          ) : null}
          <p className="text-sm leading-7 text-[light-dark(#5d6d8c,#a9b8d2)]">
            {promoTerms.some((term) => term.customized)
              ? "شروط برومو حسابك المخصصة من الإدارة معروضة فوق وهي السارية على أول دفعة لطالبك، وحالة عمولاتك بتتحدث هنا في إعداداتك الشخصية."
              : `${PROMO_SENTENCE} وحالتها بتتحدث هنا في إعداداتك الشخصية.`}
          </p>
        </section>
      ) : null}

      {auth.role === "owner" ? <AssistantsManager assistants={assistants} /> : null}

      <SectionCard title="تحصيل الاشتراك" subtitle="كاش أو تحويل بإثبات، والتسجيل من المنصة" icon="banknote" tone="violet" bodyClassName="space-y-3 p-4 sm:p-5">
        <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
          اشتراك الطالب بيتحصّل كاش في الإيد وبيتسجل من قسم الطلاب، أو بطلب دفع وتحويل وإثبات
          بتراجعه بنفسك. الإيصالات وطلبات الدفع وبيانات التحويل كلها في المدفوعات والإيصالات.
        </p>
        <Link href="/dashboard/payments" className="nz-mini-btn min-h-11">
          افتح المدفوعات والإيصالات
          <DemoIcon name="arrow" size={15} />
        </Link>
      </SectionCard>

      <SectionCard title="المظهر والإتاحة" subtitle="ليلي كامل وإعدادات إتاحة محفوظة على جهازك" icon="moon" tone="blue" bodyClassName="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle />
          <AccessibilitySettings hideLabel={false} />
        </div>
        <p className="text-sm leading-7 text-[light-dark(#5d6d8c,#a9b8d2)]">
          الوضع الليلي بيقلب اللوحة كلها، وإعدادات الإتاحة بتتحكم في حجم الخط والتباين وتقليل
          الحركة وبتتطبق على كل شاشات نظملي.
        </p>
      </SectionCard>

      <div id="sign-out" />
      <TeacherSignOut userName={auth.name} />
    </div>
  );
}
