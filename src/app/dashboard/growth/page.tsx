import { BadgePercent, CircleDollarSign, Clock3, HandCoins, Percent, ReceiptText, TrendingUp, UserPlus, Users } from "lucide-react";
import KpiCard from "@/components/dashboard/KpiCard";
import { EmptyState, SectionCard, type TeacherTone } from "@/components/dashboard/TeacherUI";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { ensureTeacherCode, teacherGrowthStats } from "@/lib/growth-server";
import { conversionPercent } from "@/lib/growth";
import { formatEGP } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherGrowthClient from "@/components/growth/TeacherGrowthClient";

export const metadata: Metadata = { title: "النمو" };
export const dynamic = "force-dynamic";

export default async function TeacherGrowthPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login");
  if (auth.role !== "owner") redirect("/dashboard");

  const [code, stats] = await Promise.all([
    ensureTeacherCode(auth.teacherId),
    teacherGrowthStats(auth.teacherId),
  ]);

  const cards = [
    { label: "طالب سجل من رابطك", value: String(stats.attributed), icon: Users, tone: "blue" as TeacherTone },
    { label: "طلب اشتراك بكودك", value: String(stats.requests), icon: UserPlus, tone: "teal" as TeacherTone },
    { label: "اشتراك مدفوع ومعتمد", value: String(stats.paid), icon: BadgePercent, tone: "violet" as TeacherTone },
    { label: "تحويل مسجل ← مدفوع", icon: Percent, tone: "amber" as TeacherTone, value: `${conversionPercent(stats.paid, stats.attributed)}%` },
    { label: "إيراد طلابك المدفوع", value: formatEGP(stats.revenue), icon: CircleDollarSign, tone: "blue" as TeacherTone },
    { label: "عمولة بانتظار الاعتماد", value: formatEGP(stats.commissionPending), icon: Clock3, tone: "amber" as TeacherTone },
    { label: "عمولة معتمدة", value: formatEGP(stats.commissionApproved), icon: ReceiptText, tone: "teal" as TeacherTone },
    { label: "عمولة اتصرفت", value: formatEGP(stats.commissionPaid), icon: HandCoins, tone: "violet" as TeacherTone },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={TrendingUp}
        tone="teal"
        title="النمو"
        subtitle="برومّوك اللي تملكه وتشاركه: كود ورابط وQR لطلابك بخصم 20%، وعمولتك 25% على كل اشتراك مدفوع فعليًا ييجي منك."
      />
      {code ? (
        <TeacherGrowthClient
          code={code.code}
          discountPercent={code.student_discount_percent}
          commissionPercent={code.teacher_commission_percent}
          teacherName={auth.name}
        />
      ) : (
        <SectionCard title="كودك ورابط طلابك" icon={TrendingUp} tone="teal">
          <EmptyState
            icon={Clock3}
            tone="amber"
            title="كود النمو لسه بيجهز"
            body="دي حالة حقيقية مش خطأ في الصفحة: الكود ما اتولّدش لحسابك بعد. حدّث الصفحة بعد شوية، ولو فضل مش ظاهر كلّم دعم المنصة على واتساب."
          />
        </SectionCard>
      )}
      <section aria-label="مؤشرات النمو والعمولات" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <KpiCard key={card.label} icon={card.icon} tone={card.tone} label={card.label} value={card.value} />
        ))}
      </section>
      <p className="text-sm leading-7 text-ink-muted">
        العمولة بتتسجل بس لما الإدارة تعتمد دفع الطالب فعليًا، مش عند مجرد طلب الاشتراك.
        صرف العمولات بيتم بالاتفاق على واتساب، وحالتها بتتحدث هنا.
      </p>
    </div>
  );
}
