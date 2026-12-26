import type { Metadata } from "next";
import Link from "next/link";
import DemoIcon from "@/components/owner/DemoIcon";
import BrandMark from "@/components/BrandMark";
import ThemeToggle from "@/components/ThemeToggle";
import { OwnerLoginForm } from "./owner-login-form";

export const metadata: Metadata = {
  title: "دخول المالك",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** دخول مالك منفصل ومخفي — نقل حرفي من renderOwnerLogin في الديمو v10. */
export default function OwnerLoginPage() {
  return (
    <main className="nz-owner-login-wrap">
      <section className="nz-owner-login-card" aria-labelledby="owner-login-title">
        <div className="nz-logo-lock">
          <BrandMark className="h-[38px] w-[38px] shrink-0" />
          <span className="lt">
            <b>نظملي</b>
            <span dir="ltr" lang="en">NAZEMLY</span>
          </span>
        </div>
        <h1 id="owner-login-title">
          <DemoIcon name="lock" size={24} /> دخول المالك
        </h1>
        <p className="sub">
          صفحة دخول منفصلة لإدارة المنصة. التحقق بيتم على السيرفر، ولا تملك صلاحية
          الدخول إلا الحسابات المعتمدة.
        </p>
        <OwnerLoginForm />
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/" className="nz-x-ghost flex-1">
            الرجوع للمنصة
          </Link>
          <ThemeToggle variant="owner" className="flex-1" />
        </div>
      </section>
    </main>
  );
}
