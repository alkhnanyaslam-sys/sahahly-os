import Link from "next/link";
import { FastForward } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import ThemeToggle from "@/components/ThemeToggle";

/**
 * هيدر الديمو المعتمد حرفيًا: شعار + «تخطي الشرح» + الوضع الليلي.
 * لا نافبار تسويقي ولا روابط أقسام قديمة. «تخطي الشرح» بيعدّي
 * الشرح الصوتي ويودّي لبطاقتي البدء (طالب/مدرس).
 */
export default function DemoHeader({ skipHref = "#choose" }: { skipHref?: string }) {
  return (
    <header className="no-print sticky top-0 z-40 w-full border-b border-line bg-[var(--background)]/95 backdrop-blur">
      <div className="shell flex h-16 items-center justify-between gap-3">
        <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="نظملي — الصفحة الرئيسية">
          <span className="brand-chip">
            <BrandMark className="h-[22px] w-[22px]" />
          </span>
          <BrandLockup />
        </Link>
        <div className="flex items-center gap-2">
          <a href={skipHref} className="btn-secondary px-3 sm:px-4">
            <FastForward size={16} aria-hidden="true" />
            تخطي الشرح
          </a>
          <ThemeToggle className="w-11 justify-center px-0" hideLabel />
        </div>
      </div>
    </header>
  );
}
