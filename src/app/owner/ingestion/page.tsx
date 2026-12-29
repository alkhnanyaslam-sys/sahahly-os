import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { IngestionClient } from "./ingestion-client";
import { OWNER_TABS, SectionTabs } from "@/components/owner/ui";

export const metadata: Metadata = { title: "AI Question Ingestion" };
export const dynamic = "force-dynamic";

/**
 * AI Question Ingestion — لوحة المالك لمراقبة استيراد الأسئلة من Google Drive.
 *
 * الصفحة نفسها محروسة بـ requireAdminScope زي باقي صفحات بوابة المالك،
 * وكل البيانات والأفعال بتعدي على /api/owner/ingestion (GET للحالة
 * والإحصاءات والملفات والسجل، وPOST لأفعال scan_now/pause/resume/retry_failed).
 * لو الـ migration لسه ما اتطبقتش، العميل بيعرض رسالة «محجوب» صريحة
 * بدل أي أرقام وهمية.
 */
export default async function OwnerIngestionPage() {
  await requireAdminScope("ingestion.manage");
  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/ingestion" items={[...OWNER_TABS.quality]} />
      <IngestionClient />
    </main>
  );
}
