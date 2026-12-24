import Link from "next/link";
import { DemoIcon, DemoLogoLock } from "@/components/entry/DemoArt";
import ThemeToggle from "@/components/ThemeToggle";

/**
 * هيدر اللاندنج حرفيًا من الديمو v10 (.intro-head في renderIntro
 * + زر ليلي من xFinalEnhance): شعار logoLock(dark) كبير،
 * «تخطي الشرح ←» ghost، و«ليلي/نهاري» ghost بأيقونة ساعة.
 * شارة «نسخة تجريبية للعرض» ما اتنقلتش لأن دي المنصة الحقيقية.
 * «تخطي الشرح» بيعدّي الشرح ويودّي لبطاقتي البدء (#choose).
 */
export default function DemoHeader({ skipHref = "#choose" }: { skipHref?: string }) {
  return (
    <header className="nz-intro-head">
      <Link href="/" aria-label="نظملي — الصفحة الرئيسية">
        <DemoLogoLock dark />
      </Link>
      <div className="nz-sp">
        <a href={skipHref} className="nz-ghost-btn">
          تخطي الشرح <DemoIcon name="arrow" />
        </a>
        <ThemeToggle variant="demo" />
      </div>
    </header>
  );
}
