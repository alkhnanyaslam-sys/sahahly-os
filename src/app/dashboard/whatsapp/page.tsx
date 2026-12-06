import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import WhatsAppSettings, {
  type WhatsAppStatus,
} from "@/components/dashboard/WhatsAppSettings";

export const dynamic = "force-dynamic";

export default async function WhatsAppPage() {
  const auth = await requirePermission("billing.manage");
  const admin = createAdminClient();

  const { data } = await admin
    .from("teacher_whatsapp_settings")
    .select(
      "provider, is_enabled, sender_phone, green_id_instance, green_api_token, green_api_url, daily_limit, min_delay_seconds"
    )
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  const initial: WhatsAppStatus = {
    configured: Boolean(data?.green_id_instance && data?.green_api_token),
    is_enabled: Boolean(data?.is_enabled && data?.provider === "green_api"),
    id_instance_hint: data?.green_id_instance
      ? `••••${String(data.green_id_instance).slice(-4)}`
      : null,
    sender_phone: data?.sender_phone ?? null,
    api_url: data?.green_api_url ?? "https://api.green-api.com",
    daily_limit: data?.daily_limit ?? 300,
    min_delay_seconds: data?.min_delay_seconds ?? 4,
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-ink">ربط رقم الواتساب</h1>
        <p className="mt-1 text-sm text-ink-muted">
          اربط رقم السنتر ليرسل حضور الطلاب والنتائج وتذكيرات الدفع لأولياء الأمور تلقائيًا
          من رقمك.
        </p>
      </header>

      <WhatsAppSettings initial={initial} />
    </div>
  );
}
