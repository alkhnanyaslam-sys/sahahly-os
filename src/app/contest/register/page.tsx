import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { requireContestContext } from "@/lib/contest/auth";
import RegisterForm from "./register-form";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata({
  title: "بيانات المشاركة",
  description: "كمّل بيانات مشاركتك في مسابقة نظملي.",
  path: "/contest/register",
  ogTitle: "بيانات المشاركة | مسابقة نظملي",
  index: false,
});

export default async function ContestRegisterPage() {
  const context = await requireContestContext();

  if (!context.contest) {
    return (
      <section className="empty-state">
        <h1 className="text-xl font-extrabold">مفيش مسابقة مفتوحة دلوقتي</h1>
        <p className="mt-2 text-sm text-ink-soft">أول ما تفتح مسابقة هتقدر تسجّل بياناتك. لحد وقتها مفيش تسجيل أو رفع متاح.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/contest/rules" className="btn-primary">اقرأ القواعد</Link>
          <Link href="/contest" className="link-quiet min-h-11">رجوع للمسابقة</Link>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="title">بيانات المشاركة</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          بنستخدم حسابك الحالي على نظملي ({context.email ?? "بدون بريد"}). مفيش حساب تاني ومفيش كلمة سر جديدة.
        </p>
      </header>
      <RegisterForm
        initial={{
          full_name: context.participant?.full_name ?? "",
          display_name: context.participant?.display_name ?? "",
          whatsapp: context.participant?.whatsapp_number ?? "",
          academic_track: context.participant?.academic_track ?? "",
          educational_system: context.participant?.educational_system ?? "",
          governorate: context.participant?.governorate ?? "",
        }}
        alreadyRegistered={Boolean(context.participant)}
        verified={Boolean(context.participant?.whatsapp_verified_at)}
      />
    </div>
  );
}
