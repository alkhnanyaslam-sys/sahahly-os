import Link from "next/link";
import { Crown, FileText, GraduationCap, Sparkles, Star, TrendingUp, Wallet } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { teacherGrowthStats } from "@/lib/growth-server";
import { TEACHER_TIERS } from "@/lib/pricing";
import { formatEGP, toArabicDigits } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import { DemoMetric } from "@/components/dashboard/TeacherDemo";

export const dynamic = "force-dynamic";
export const metadata = { title: "النمو" };

const PLAN_FEATURES: Record<string, string> = {
  starter: "حتى 60 طالب + حضور QR",
  pro: "طلاب بلا حد + تصحيح ذكي + تقارير",
  center: "فروع ومدرسين متعددين",
};
const PLAN_NAMES: Record<string, string> = {
  starter: "Starter",
  pro: "Pro",
  center: "السنتر",
};

/**
 * النمو بجسم الديمو: مقاييس الخطة/الإحالة/العمولات/النمو، روابط
 * الفواتير والمدفوعات، وبطاقات الخطط. كود البرومو نفسه في الإعدادات
 * الشخصية فقط (سجل التعديلات يعلو على الديمو القديم)، فهنا زر مباشر له.
 */
export default async function TeacherGrowthPage() {
  const auth = await requirePermission("billing.manage");
  const admin = createAdminClient();
  const [{ data: teacher }, stats] = await Promise.all([
    admin
      .from("teachers")
      .select("plan")
      .eq("id", auth.teacherId)
      .maybeSingle<{ plan: string | null }>(),
    teacherGrowthStats(auth.teacherId),
  ]);
  const planId = (teacher?.plan ?? "").toLowerCase();
  const currentTier = TEACHER_TIERS.find((t) => planId.includes(t.id)) ?? null;
  const commissionDue = stats.commissionPending + stats.commissionApproved;

  return (
    <div>
      <div className="nz-x-quick">
        <Link href="/pricing" className="nz-btn nz-violet nz-sm">
          <Crown size={15} aria-hidden="true" /> أسعار الطالب والمدرس والأسئلة الشائعة
        </Link>
      </div>
      <PageHeader
        icon={TrendingUp}
        tone="violet"
        title="الاشتراك والنمو"
        subtitle="خطتك، رابط الإحالة، وعمولاتك."
      />

      <div className="nz-metrics">
        <DemoMetric
          label={<><Star size={14} aria-hidden="true" /> خطتك</>}
          value={
            <span style={{ fontSize: "1.25rem", paddingTop: ".35rem", display: "block" }}>
              {currentTier ? `${PLAN_NAMES[currentTier.id]} للمدرس` : "الخطة الحالية"}
            </span>
          }
        >
          <span className="d">
            {currentTier && !currentTier.onRequest
              ? `${toArabicDigits(currentTier.monthly)} ج.م / شهر`
              : "التفاصيل في فواتير الاشتراك"}
          </span>
        </DemoMetric>
        <DemoMetric
          label={<><GraduationCap size={14} aria-hidden="true" /> طلاب من إحالتك</>}
          value={toArabicDigits(stats.attributed)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>خصم ٪20 لطلابك</span>
        </DemoMetric>
        <DemoMetric
          label={<><Wallet size={14} aria-hidden="true" /> عمولات مستحقة</>}
          value={formatEGP(commissionDue)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>٪25 من المدفوع فعليًا بعد الخصم، مرة واحدة</span>
        </DemoMetric>
        <DemoMetric
          label={<><TrendingUp size={14} aria-hidden="true" /> نمو الشهر</>}
          value={toArabicDigits(stats.paid)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>
            ▲ {toArabicDigits(stats.requests)} طلب اشتراك بكودك
          </span>
        </DemoMetric>
      </div>

      <section className="nz-tcard">
        <h3 style={{ display: "flex", alignItems: "center", gap: ".45rem" }}>
          <Sparkles size={19} aria-hidden="true" /> كود البرومو الخاص بيك — شاركه مع طلابك
        </h3>
        <p className="nz-card-sub" style={{ marginTop: ".4rem" }}>
          الكود ده بتاعك انت من المنصة، وانت مش بتدخل أي كود. الطالب هو اللي يدخله عند تفعيل
          باقته فياخد <b>خصم 20٪ مرة واحدة على أول دفعة</b>، وانت تكسب{" "}
          <b>عمولة 25٪ من المدفوع فعليًا بعد الخصم مرة واحدة</b> — مفيش عمولة على التجديدات.
          الكود والرابط والـ QR وعمولاتك في إعداداتك الشخصية.
        </p>
        <Link href="/dashboard/settings#promo" className="nz-btn nz-violet nz-sm" style={{ marginTop: ".9rem" }}>
          البرومو والعمولات في إعداداتي
        </Link>
        <p className="text-sm" style={{ color: "var(--nz-muted)", marginTop: ".7rem" }}>
          <b>ملحوظة:</b> كود البرومو ورابط الإحالة للخصم والعمولة، وده غير رابط انضمام المجموعة
          اللي بيدخّل الطالب في مجموعتك بعد موافقتك.
        </p>
      </section>

      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1rem" }}>
        <Link href="/dashboard/billing" className="nz-ghost-btn">
          <FileText size={15} aria-hidden="true" /> فواتير الاشتراك
        </Link>
        <Link href="/dashboard/payments" className="nz-ghost-btn">
          <Wallet size={15} aria-hidden="true" /> مدفوعات الطلاب والإيصالات
        </Link>
      </div>

      <div className="nz-g3" style={{ marginTop: "1rem" }}>
        {TEACHER_TIERS.map((tier) => {
          const isCurrent = currentTier?.id === tier.id;
          return (
            <section
              key={tier.id}
              className="nz-tcard"
              style={{ textAlign: "center", ...(tier.id === "pro" ? { border: "2px solid var(--nz-violet)" } : {}) }}
            >
              <h3>{PLAN_NAMES[tier.id]}</h3>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, fontFamily: '"Rubik","IBM Plex Sans Arabic",sans-serif' }}>
                {tier.onRequest ? "بالاتفاق" : toArabicDigits(tier.monthly)}{" "}
                <span className="text-sm" style={{ color: "var(--nz-muted)" }}>
                  {tier.onRequest ? "" : "ج.م/شهر"}
                </span>
              </div>
              <p className="nz-card-sub" style={{ minHeight: "2.6rem" }}>
                {PLAN_FEATURES[tier.id]}
                {tier.yearly ? ` — أو ${toArabicDigits(tier.yearly)} ج.م سنويًا` : ""}
              </p>
              <Link
                href="/dashboard/billing"
                className={isCurrent ? "nz-ghost-btn" : "nz-btn nz-violet nz-sm"}
                style={{ width: "100%", justifyContent: "center" }}
              >
                {isCurrent ? "✓ خطتك الحالية" : "الترقية عبر واتساب"}
              </Link>
            </section>
          );
        })}
      </div>
    </div>
  );
}
