import type { Metadata } from "next";
import { Fingerprint, ShieldCheck } from "lucide-react";
import { OwnerLoginForm } from "./owner-login-form";

export const metadata: Metadata = {
  title: "تسجيل دخول المالك",
};

export const dynamic = "force-dynamic";

export default function OwnerLoginPage() {
  return (
    <main className="mx-auto flex min-h-[78vh] max-w-7xl items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
      <section className="panel grid w-full max-w-5xl overflow-hidden md:grid-cols-[1.02fr_0.98fr]">
        <div className="auth-panel relative hidden min-h-[560px] p-10 text-white md:flex md:flex-col md:justify-between">
          <div className="relative z-10 flex size-12 items-center justify-center rounded-card bg-white/10 ring-1 ring-white/15">
            <ShieldCheck size={26} aria-hidden="true" />
          </div>
          <div className="relative z-10 max-w-sm">
            <p className="mb-4 text-sm font-bold text-blue-200">مساحة الإدارة المركزية</p>
            <h1 className="text-3xl font-extrabold leading-[1.45]">إدارة المنصة، بوضوح وتحكّم.</h1>
            <p className="mt-4 text-sm leading-7 text-blue-100">
              راقب النشاط، أدر حسابات المدرسين، وراجع سجل الأمان من مكان واحد.
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-2 text-xs font-semibold text-blue-200">
            <Fingerprint size={16} aria-hidden="true" />
            <span>جلسة مشفّرة ومخصّصة للمالك</span>
          </div>
        </div>

        <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">
          <div className="mb-8 md:hidden">
            <span className="tile-accent size-12">
              <ShieldCheck size={25} aria-hidden="true" />
            </span>
          </div>
          <p className="text-sm font-bold text-brand dark:text-blue-400">مرحبًا بعودتك</p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-ink">تسجيل دخول المالك</h2>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            أدخل بريد المالك المعتمد وكلمة السر لإكمال تسجيل الدخول.
          </p>

          <div className="mt-8">
            <OwnerLoginForm />
          </div>

          <p className="mt-6 text-center text-xs leading-6 text-ink-muted">
            هذه المساحة غير مفهرسة، ولا تملك صلاحية الدخول إلا الحسابات المعتمدة.
          </p>
        </div>
      </section>
    </main>
  );
}
