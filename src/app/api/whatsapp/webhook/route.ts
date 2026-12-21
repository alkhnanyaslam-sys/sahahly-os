import { GET as webhookGET, POST as webhookPOST } from "@/app/api/webhooks/whatsapp/route";

/**
 * المسار اللي بيتحط في لوحة Meta.
 *
 * المنطق كله في `api/webhooks/whatsapp` (توقيع + أحداث حالة + رسائل واردة).
 * الراوت ده اسم مقروء للي بيظبط الإعدادات، ومش بيكرر الكود — لو اتصلح في
 * مكان، الاتنين بيتصلحوا.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = webhookGET;
export const POST = webhookPOST;
