import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { ensureTeacherCode, teacherGrowthStats } from "@/lib/growth-server";
import { conversionPercent } from "@/lib/growth";
import { formatEGP } from "@/lib/utils";
import PageHeader from "@/components/dashboard/PageHeader";
import TeacherGrowthClient from "@/components/growth/TeacherGrowthClient";

export const metadata: Metadata = { title: "نمو طلابي والعمولات" };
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
    { label: "طالب سجل من رابطك", value: String(stats.attributed) },
    { label: "طلب اشتراك بكودك", value: String(stats.requests) },
    { label: "اشتراك مدفوع ومعتمد", value: String(stats.paid) },
    { label: "تحويل مسجل ← مدفوع", value: `${conversionPercent(stats.paid, stats.attributed)}%` },
    { label: "إيراد طلابك المدفوع", value: formatEGP(stats.revenue) },
    { label: "عمولة بانتظار الاعتماد", value: formatEGP(stats.commissionPending) },
    { label: "عمولة معتمدة", value: formatEGP(stats.commissionApproved) },
    { label: "عمولة اتصرفت", value: formatEGP(stats.commissionPaid) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="نمو طلابي والعمولات"
        subtitle="كود خصم ورابط وQR لطلابك، وعمولتك على كل اشتراك مدفوع ييجي منك."
      />
      {code ? (
        <TeacherGrowthClient
          code={code.code}
          discountPercent={code.student_discount_percent}
          commissionPercent={code.teacher_commission_percent}
          teacherName={auth.name}
        />
      ) : (
        <section className="card p-5">
          <p className="text-sm text-ink-soft">
            كود النمو بيجهز — حدّث الصفحة بعد شوية، ولو فضل مش ظاهر كلّمنا على واتساب.
          </p>
        </section>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="card space-y-1 p-5">
            <p className="text-sm text-ink-muted">{card.label}</p>
            <p className="text-2xl font-extrabold tabular-nums text-ink">{card.value}</p>
          </article>
        ))}
      </section>
      <p className="text-sm leading-7 text-ink-muted">
        العمولة بتتسجل بس لما الإدارة تعتمد دفع الطالب فعليًا، مش عند مجرد طلب الاشتراك.
        صرف العمولات بيتم بالاتفاق على واتساب، وحالتها بتتحدث هنا.
      </p>
    </div>
  );
}
