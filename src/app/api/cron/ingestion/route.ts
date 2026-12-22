import { runScan } from "@/lib/ingestion/scan";
import { processQueue } from "@/lib/ingestion/process";
import { addLog, getSettings } from "@/lib/ingestion/store";
import type { ProcessQueueResult } from "@/lib/ingestion/types";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Cron نظام الـingestion (من vercel.json؛ يومي على Hobby، ساعي يتطلب Pro).
 *
 * محمي بـCRON_SECRET بنفس نمط /api/cron/backup: Vercel بيبعت
 * Authorization: Bearer ${CRON_SECRET}. من غير السر الراوت مقفول.
 *
 * التسلسل: مسح Drive (اكتشاف/طابور) ثم معالجة دفعة محدودة عبر
 * processQueue من src/lib/ingestion/process.ts (adapter فوق
 * pipeline.ts بتاع وكيل المعالجة — توقيعه processQueue(files, deps)
 * بعقود محلية، فالربط المباشر من هنا كان هيبقى غلط).
 * الـadapter موصّل فعليًا (process.ts فوق pipeline.ts).
 *
 * النظام نفسه مقفول افتراضيًا (ingestion_settings.enabled=false)
 * لحد ما صاحب المشروع يفعّله بعد تطبيق الـmigration وضبط مفاتيح Drive.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return (request.headers.get("authorization") ?? "") === `Bearer ${secret}`;
}

async function runProcessQueue(limit: number): Promise<ProcessQueueResult & { connected: boolean }> {
  try {
    const result = await processQueue({ limit, deadlineMs: 240_000 });
    return { connected: true, ...result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    await addLog({
      level: "error",
      message: `معالجة طابور ingestion فشلت: ${message}`,
    }).catch(() => undefined);
    return {
      connected: true,
      ok: false,
      processed: 0,
      completed: 0,
      failed: 0,
      held: 0,
      published: 0,
      error: message,
    };
  }
}

async function handle(request: Request) {
  if (!process.env.CRON_SECRET) {
    return Response.json({ error: "CRON_SECRET مش مضبوط على السيرفر." }, { status: 500 });
  }
  if (!authorized(request)) {
    return Response.json({ error: "مش مسموح." }, { status: 401 });
  }

  try {
    const settings = await getSettings();
    if (!settings.enabled || settings.paused) {
      return Response.json({
        ok: true,
        skipped: true,
        reason: !settings.enabled ? "النظام مقفول (enabled=false)." : "النظام موقوف (paused=true).",
      });
    }

    const scan = await runScan({ mode: "auto" });
    const batchLimit = Number(process.env.INGESTION_BATCH_LIMIT ?? "5") || 5;
    const processed =
      scan.mode === "skipped"
        ? { connected: false, skipped: true, reason: scan.reason }
        : await runProcessQueue(batchLimit);

    return Response.json({ ok: true, scan, process: processed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
