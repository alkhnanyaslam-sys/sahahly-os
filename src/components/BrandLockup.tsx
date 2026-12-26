import { DemoLogoLock } from "@/components/DemoIcon";

/** قفل العلامة الرسمي الوحيد: البلاطة + «نظملي / NAZEMLY OS». */
export default function BrandLockup({ dark = false }: { dark?: boolean }) {
  return <DemoLogoLock dark={dark} />;
}
