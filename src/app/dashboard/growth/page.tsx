import Link from "next/link";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { teacherGrowthStats, teacherPromoTerms } from "@/lib/growth-server";
import { billingPlans, currentSubscription } from "@/lib/billing-server";
import { livePricing } from "@/lib/live-pricing";
import { formatEGP, toArabicDigits } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import { DemoMetric } from "@/components/dashboard/TeacherDemo";

export const dynamic = "force-dynamic";
export const metadata = { title: "النمو" };

const PLAN_FEATURES: Record<string, string> = {
  starter: "حتى 150 طالب + حضور QR",
  pro: "حتى 600 طالب + تصحيح ذكي + تقارير",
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
  const [{ data: teacher }, stats, subscription] = await Promise.all([
    admin
      .from("teachers")
      .select("plan")
      .eq("id", auth.teacherId)
      .maybeSingle<{ plan: string | null }>(),
    teacherGrowthStats(auth.teacherId),
    currentSubscription("teacher", auth.teacherId),
  ]);
  const planId = (teacher?.plan ?? "").toLowerCase();
  const pricing = await livePricing();
  const promoTerms = await teacherPromoTerms(
    auth.teacherId,
    (await billingPlans("student")).plans
  );
  const promoFinal = (key: string, fallback: number) =>
    promoTerms.find((term) => term.plan_key === key)?.final_amount ?? fallback;
  const promoCommission = (key: string, fallback: number) =>
    promoTerms.find((term) => term.plan_key === key)?.commission_amount ?? fallback;
  const paidSubscriptionActive =
    subscription?.status === "active" &&
    (!subscription.ends_at || Date.parse(subscription.ends_at) > Date.now());
  const currentTier = paidSubscriptionActive
    ? pricing.teacher.find((t) => planId.includes(t.id) || subscription.plan_code?.includes(t.id)) ?? null
    : null;
  const commissionDue = stats.commissionPayable + stats.commissionApproved;

  return (
    <div>
      <div className="nz-x-quick">
        <Link href="/pricing" className="nz-btn nz-violet nz-sm">
          <DemoIcon name="crown" size={15} /> أسعار الطالب والمدرس والأسئلة الشائعة
        </Link>
      </div>
      <PageHeader
        icon="chart"
        title="الاشتراك والنمو"
        subtitle="خطتك، رابط الإحالة، وعمولاتك."
      />

      <div className="nz-metrics">
        <DemoMetric
          label={<><DemoIcon name="star" size={14} /> خطتك</>}
          value={
            <span style={{ fontSize: "1.25rem", paddingTop: ".35rem", display: "block" }}>
              {currentTier ? `${PLAN_NAMES[currentTier.id]} للمدرس` : "البداية المجانية الدائمة"}
            </span>
          }
        >
          <span className="d">
            {currentTier && !currentTier.onRequest
              ? `${toArabicDigits(currentTier.monthly)} ج.م / شهر`
              : "حدود البداية شغالة من غير دفع"}
          </span>
        </DemoMetric>
        <DemoMetric
          label={<><DemoIcon name="grad" size={14} /> طلاب من إحالتك</>}
          value={toArabicDigits(stats.attributed)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>سعر برومو ثابت لطلابك</span>
        </DemoMetric>
        <DemoMetric
          label={<><DemoIcon name="wallet" size={14} /> عمولات مستحقة قابلة للصرف</>}
          value={formatEGP(commissionDue)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>مؤجلة {formatEGP(stats.commissionPending)} · ملغاة {formatEGP(stats.commissionCancelled)} · ثابتة مرة واحدة</span>
        </DemoMetric>
        <DemoMetric
          label={<><DemoIcon name="chart" size={14} /> نمو الشهر</>}
          value={toArabicDigits(stats.paid)}
        >
          <span className="d" style={{ color: "var(--nz-green)" }}>
            ▲ {toArabicDigits(stats.requests)} طلب اشتراك بكودك
          </span>
        </DemoMetric>
      </div>

      <section className="nz-tcard">
        <h3 style={{ display: "flex", alignItems: "center", gap: ".45rem" }}>
          <DemoIcon name="spark" size={19} /> كود البرومو الخاص بيك — شاركه مع طلابك
        </h3>
        <p className="nz-card-sub" style={{ marginTop: ".4rem" }}>
          الكود ده بتاعك انت من المنصة، وانت مش بتدخل أي كود. الطالب هو اللي يدخله عند تفعيل
          باقته فيدفع <b>{promoFinal("smart", 99)} ذكية أو {promoFinal("term", 449)} ترم أو {promoFinal("camp", 199)} معسكر مرة واحدة على أول دفعة</b>، وانت تكسب <b>عمولة {promoCommission("smart", 20)} أو {promoCommission("term", 60)} أو {promoCommission("camp", 40)} جنيهًا</b> تتصرف بعد إكمال أول شهر أو انتهاء استرداد الترم — مفيش عمولة على التجديدات.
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
          <DemoIcon name="doc" size={15} /> فواتير الاشتراك
        </Link>
        <Link href="/dashboard/payments" className="nz-ghost-btn">
          <DemoIcon name="wallet" size={15} /> مدفوعات الطلاب والإيصالات
        </Link>
      </div>

      <div className="nz-g3" style={{ marginTop: "1rem" }}>
        {pricing.teacher.map((tier) => {
          const isCurrent = currentTier?.id === tier.id;
          return (
            <section
              key={tier.id}
              className="nz-tcard"
              style={{ textAlign: "center", ...(tier.id === "pro" ? { border: "2px solid var(--nz-violet)" } : {}) }}
            >
              <h3>{PLAN_NAMES[tier.id]}</h3>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, fontFamily: 'var(--font-rubik),var(--font-plex-arabic),sans-serif' }}>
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
