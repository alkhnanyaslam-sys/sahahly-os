import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { driveConfigured } from "@/lib/ingestion/drive";
import { runScan } from "@/lib/ingestion/scan";
import {
  addLog,
  getSettings,
  getStats,
  listFiles,
  listJobs,
  listLogs,
  retryFailed,
  updateSettings,
} from "@/lib/ingestion/store";
import type { IngestionFileStatus, RightsStatus } from "@/lib/ingestion/types";
import { INGESTION_FILE_STATUSES, RIGHTS_STATUSES } from "@/lib/ingestion/types";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * لوحة تحكم المالك في نظام الـingestion (وكيل الواجهة يستهلك ده).
 * الصلاحية بنطاق ingestion.manage (مالك/مدير عام/مدير محتوى)
 * (platform_admins + OWNER_EMAIL + جلسة مالك).
 *
 * GET  ?status=&rights=&limit=  → settings + stats + files + jobs + logs
 * POST { action }               → scan_now | pause | resume | retry_failed
 *                                  | enable | disable
 */
const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function requireOwner() {
  try {
    await requireApiAdminScope("ingestion.manage");
    return null;
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }
}

export async function GET(request: NextRequest) {
  const denied = await requireOwner();
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  const statusParam = params.get("status");
  const rightsParam = params.get("rights");
  const status = INGESTION_FILE_STATUSES.includes(statusParam as IngestionFileStatus)
    ? (statusParam as IngestionFileStatus)
    : undefined;
  const rightsStatus = RIGHTS_STATUSES.includes(rightsParam as RightsStatus)
    ? (rightsParam as RightsStatus)
    : undefined;
  const limit = Math.min(Math.max(Number(params.get("limit") ?? "100") || 100, 1), 500);

  try {
    const [settings, stats, files, jobs, logs] = await Promise.all([
      getSettings(),
      getStats(),
      listFiles({ status, rightsStatus, limit }),
      listJobs({ limit: 100 }),
      listLogs({ limit: 100 }),
    ]);
    return NextResponse.json(
      { settings, stats, files, jobs, logs, driveConfigured: driveConfigured() },
      { headers: HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    return fail(`مقدرناش نقرا حالة الـingestion: ${message}`, 500);
  }
}

type OwnerAction = "scan_now" | "pause" | "resume" | "retry_failed" | "enable" | "disable";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  const denied = await requireOwner();
  if (denied) return denied;

  let body: { action?: string; mode?: string };
  try {
    body = (await request.json()) as { action?: string; mode?: string };
  } catch {
    return fail("الطلب مش مظبوط.", 400);
  }
  const action = body.action as OwnerAction | undefined;

  try {
    switch (action) {
      case "scan_now": {
        // force: المالك يقدر يمسح حتى لو النظام مقفول/موقوف؛ القفل لا يُتجاوز.
        const scan = await runScan({
          force: true,
          mode: body.mode === "full" ? "full" : body.mode === "incremental" ? "incremental" : "auto",
        });
        return NextResponse.json({ ok: true, action, scan }, { headers: HEADERS });
      }
      case "pause": {
        const settings = await updateSettings({ paused: true });
        await addLog({ message: "المالك أوقف نظام الـingestion مؤقتًا." });
        return NextResponse.json({ ok: true, action, settings }, { headers: HEADERS });
      }
      case "resume": {
        const settings = await updateSettings({ paused: false });
        await addLog({ message: "المالك استأنف نظام الـingestion." });
        return NextResponse.json({ ok: true, action, settings }, { headers: HEADERS });
      }
      case "enable": {
        const settings = await updateSettings({ enabled: true, paused: false });
        await addLog({ message: "المالك فعّل نظام الـingestion." });
        return NextResponse.json({ ok: true, action, settings }, { headers: HEADERS });
      }
      case "disable": {
        const settings = await updateSettings({ enabled: false });
        await addLog({ message: "المالك قفل نظام الـingestion." });
        return NextResponse.json({ ok: true, action, settings }, { headers: HEADERS });
      }
      case "retry_failed": {
        const retried = await retryFailed();
        await addLog({
          message: `إعادة محاولة الفاشل: ${retried.files} ملف، ${retried.jobs} مهمة.`,
          meta: { ...retried },
        });
        return NextResponse.json({ ok: true, action, retried }, { headers: HEADERS });
      }
      default:
        return fail(
          "action غير معروف: scan_now | pause | resume | retry_failed | enable | disable.",
          400
        );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    return fail(message, 500);
  }
}
