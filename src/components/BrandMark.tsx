import { DemoLogoMark } from "@/components/DemoIcon";

/**
 * علامة نظملي الرسمية الوحيدة (بلاطة الديمو المتدرجة وحرف N الأبيض
 * والنقطة الكهرمانية) — نفس التنفيذ في كل مكان، بلا نسخ مرسومة تانية.
 */
export default function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return <DemoLogoMark className={className} />;
}
