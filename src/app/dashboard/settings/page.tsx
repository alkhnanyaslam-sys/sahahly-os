import Link from "next/link";
import { ArrowLeft, BadgePercent, Banknote, Bell, CircleDollarSign, Clock3, Globe, HandCoins, MessageCircle, Moon, Percent, ReceiptText, Settings, ShieldCheck, TrendingUp, UserPlus, UserRound, Users } from "lucide-react";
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
import { ensureTeacherCode, teacherGrowthStats } from "@/lib/growth-server";
import { conversionPercent } from "@/lib/growth";
import { formatEGP } from "@/lib/utils";
import TeacherGrowthClient from "@/components/growth/TeacherGrowthClient";
import InstallApp from "@/components/InstallApp";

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
  const growthCards = growthStats
    ? [
        { label: "طالب سجل من رابطك", value: String(growthStats.attributed), icon: Users, tone: "blue" as TeacherTone },
        { label: "طلب اشتراك بكودك", value: String(growthStats.requests), icon: UserPlus, tone: "teal" as TeacherTone },
        { label: "اشتراك مدفوع ومعتمد", value: String(growthStats.paid), icon: BadgePercent, tone: "violet" as TeacherTone },
        { label: "تحويل مسجل ← مدفوع", icon: Percent, tone: "amber" as TeacherTone, value: `${conversionPercent(growthStats.paid, growthStats.attributed)}%` },
        { label: "إيراد طلابك المدفوع", value: formatEGP(growthStats.revenue), icon: CircleDollarSign, tone: "blue" as TeacherTone },
        { label: "عمولة بانتظار الاعتماد", value: formatEGP(growthStats.commissionPending), icon: Clock3, tone: "amber" as TeacherTone },
        { label: "عمولة معتمدة", value: formatEGP(growthStats.commissionApproved), icon: ReceiptText, tone: "teal" as TeacherTone },
        { label: "عمولة اتصرفت", value: formatEGP(growthStats.commissionPaid), icon: HandCoins, tone: "violet" as TeacherTone },
      ]
    : [];

  return (
    <div className="space-y-5">

      {/* ترتيب الديمو: حسابي والأمان، جلسة الجهاز والتثبيت، واتساب المدرس،
          مفاتيح الإعدادات، بيانات الحساب، ثم البرومو وبقية الأقسام الحقيقية. */}
      <section className="nz-tcard" style={{ marginBottom: "1rem" }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: ".45rem" }}>
          <ShieldCheck size={20} aria-hidden="true" /> حسابي والأمان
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
          <ShieldCheck size={20} aria-hidden="true" /> جلسة محفوظة على الجهاز ده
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
        <SectionCard title="واتساب المدرس — رقمي الخاص" icon={MessageCircle} tone="teal" bodyClassName="p-4 sm:p-5">
          <p className="text-sm leading-7 text-ink-soft">
            رقم واتساب المدرس بيتربط ويتغيّر من حساب المدرس نفسه بس — حسابك الحالي مساعد، فالإعداد ده مقفول عليك.
            الرسائل الجاهزة بتتفتح في واتساب المدرس وهو اللي يبعتها بنفسه، واحدًا تلو الآخر.
          </p>
        </SectionCard>
      )}

      <PageHeader
        icon={Settings}
        tone="navy"
        title="الإعدادات"
        subtitle="تحكم في حسابك وتنبيهاتك."
      />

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

      <section className="nz-tcard">
        <div className="nz-rows">
          <div className="nz-row-item">
            <div>
              <b><Bell size={16} aria-hidden="true" className="inline" /> إشعارات المنصة</b>
              <span className="sub">تنبيه عند تسليم واجب أو اكتمال تصحيح</span>
            </div>
            <span className="end">
              <Link href="/dashboard/notifications" className="nz-mini-btn">إشعاراتي</Link>
            </span>
          </div>
          <div className="nz-row-item">
            <div>
              <b><MessageCircle size={16} aria-hidden="true" className="inline" /> تقارير واتساب لولي الأمر</b>
              <span className="sub">تقرير أسبوعي لكل طالب — بيتبعت من واتسابك انت بإيدك</span>
            </div>
            <span className="end">
              <Link href="/dashboard/reports" className="nz-mini-btn">التقارير</Link>
            </span>
          </div>
          <div className="nz-row-item">
            <div>
              <b><Globe size={16} aria-hidden="true" className="inline" /> صفحة مدرس عامة</b>
              <span className="sub">طلاب جداد يقدروا يلاقوك ويسجلوا — روابط مجموعاتك هي بوابتك</span>
            </div>
            <span className="end">
              <Link href="/dashboard/groups" className="nz-mini-btn">روابط المجموعات</Link>
            </span>
          </div>
          <div className="nz-row-item">
            <div>
              <b><Moon size={16} aria-hidden="true" className="inline" /> الوضع الليلي</b>
              <span className="sub">ليلي حقيقي بيقلب اللوحة كلها</span>
            </div>
            <span className="end">
              <ThemeToggle variant="demo" />
            </span>
          </div>
        </div>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.1rem" }}>
          <a href="#promo" className="nz-btn nz-violet nz-sm">حفظ الإعدادات</a>
          <a href="#sign-out" className="nz-ghost-btn">تسجيل الخروج</a>
        </div>
      </section>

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

      {auth.role === "owner" ? (
        <section id="promo" aria-label="البرومو كود الخاص بيك وعمولاتك" className="space-y-4">
          {promoCode ? (
            <TeacherGrowthClient
              code={promoCode.code}
              discountPercent={promoCode.student_discount_percent}
              commissionPercent={promoCode.teacher_commission_percent}
              teacherName={displayName}
            />
          ) : (
            <SectionCard title="كودك ورابط طلابك" icon={TrendingUp} tone="teal" bodyClassName="p-4 sm:p-5">
              <p className="text-sm leading-7 text-ink-soft">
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
          <p className="text-sm leading-7 text-ink-muted">
            طالبك بياخد خصم 20٪ مرة واحدة بس على أول دفع، وإنت عمولتك 25٪ من المبلغ اللي الطالب دفعه فعلًا بعد الخصم، مرة واحدة بس في العمر لكل طالب، وفقط لو أول دفعة للطالب كانت
            ببرومو كودك واعتمدتها الإدارة فعليًا. مفيش عمولة على التجديدات أو الدفعات
            اللي بعد كده، ولا لو الطالب دفع أول مرة من غير كودك. صرف العمولات بيتم
            بالاتفاق على واتساب، وحالتها بتتحدث هنا في إعداداتك الشخصية.
          </p>
        </section>
      ) : null}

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

      <div id="sign-out" />
      <TeacherSignOut userName={auth.name} />
    </div>
  );
}
