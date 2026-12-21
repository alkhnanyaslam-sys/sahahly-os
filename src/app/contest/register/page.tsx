import Link from "next/link";
import { requireContestContext } from "@/lib/contest/auth";
import { isVerified, maskEmail } from "@/lib/contest/approval";
import { emailOtpConfigured, whatsappLinkConfigured } from "@/lib/contest/otp";
import RegisterForm from "./register-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "بيانات المشاركة" };

export default async function ContestRegisterPage() {
  const context = await requireContestContext();

  if (!context.contest) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-extrabold">مفيش مسابقة مفتوحة دلوقتي</h1>
        <p className="mt-2 text-sm text-slate-600">أول ما تفتح مسابقة هتقدر تسجّل بياناتك.</p>
        <Link href="/contest" className="mt-5 inline-flex text-sm font-bold text-sky-700">
          رجوع
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">بيانات المشاركة</h1>
        <p className="mt-2 text-sm leading-7 text-slate-600">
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
        verified={context.participant ? isVerified(context.participant) : false}
        active={context.participant?.participant_status === "active"}
        rejected={context.participant?.participant_status === "disqualified"}
        decisionNote={context.participant?.decision_note ?? null}
        emailMasked={maskEmail(context.email)}
        channels={{
          email: Boolean(context.email) && emailOtpConfigured(),
          whatsapp: whatsappLinkConfigured(),
        }}
        verificationOpenInitially={
          Boolean(context.participant) && !(context.participant ? isVerified(context.participant) : false)
        }
      />
    </div>
  );
}
