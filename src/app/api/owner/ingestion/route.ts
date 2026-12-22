import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { driveConfigReport, driveConfigured, testDriveConnection } from "@/lib/ingestion/drive";
import { processSingleFileTest } from "@/lib/ingestion/process";
import { isServable } from "@/lib/ingestion/rights";
import { runScan } from "@/lib/ingestion/scan";
import {
  addLog,
  getFileById,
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
      {
        settings,
        stats,
        files,
        jobs,
        logs,
        driveConfigured: driveConfigured(),
        config: driveConfigReport(),
        tablesReady: true,
      },
      { headers: HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    // حتى لو الجداول لسه مش مطبقة، المالك لازم يشوف إعداد Drive الناقص.
    return NextResponse.json(
      {
        error: `مقدرناش نقرا حالة الـingestion: ${message}`,
        driveConfigured: driveConfigured(),
        config: driveConfigReport(),
        tablesReady: false,
      },
      { status: 500, headers: HEADERS }
    );
  }
}

type OwnerAction =
  | "scan_now"
  | "pause"
  | "resume"
  | "retry_failed"
  | "enable"
  | "disable"
  | "test_connection"
  | "test_file";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  const denied = await requireOwner();
  if (denied) return denied;

  let body: { action?: string; mode?: string; fileId?: string; dryRun?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return fail("الطلب مش مظبوط.", 400);
  }
  const action = body.action as OwnerAction | undefined;

  try {
    switch (action) {
      case "test_connection": {
        // آمن: ميتاداتا بس، لا تنزيل ولا كتابة. بيشتغل حتى لو النظام مقفول.
        try {
          const test = await testDriveConnection();
          await addLog({
            level: test.ok ? "info" : "warn",
            message: `اختبار اتصال Drive: ${test.message}`,
            meta: { mode: test.mode, folder: test.folder?.name ?? null },
          }).catch(() => undefined);
          return NextResponse.json({ ok: test.ok, action, test, config: driveConfigReport() }, { headers: HEADERS });
        } catch (error) {
          const message = error instanceof Error ? error.message : "خطأ غير معروف";
          return NextResponse.json(
            { ok: false, action, error: message, config: driveConfigReport() },
            { status: 502, headers: HEADERS }
          );
        }
      }
      case "test_file": {
        // ملف رسمي/داخلي/مرخّص صغير واحد: dry-run افتراضيًا، والإدخال
        // الفعلي staging بس. من غير fileId بنختار أصغر ملف QUEUED قابل.
        if (!driveConfigured()) {
          return fail(`Drive مش مهيأ: ${driveConfigReport().summary}`, 409);
        }
        let file = body.fileId ? await getFileById(body.fileId) : null;
        if (body.fileId && !file) return fail("الملف مش موجود في قائمة الـingestion.", 404);
        if (!file) {
          const queued = (await listFiles({ status: "QUEUED", limit: 200 }))
            .filter((f) => f.source_available && isServable(f.rights_status))
            .sort((a, b) => (a.size_bytes ?? Infinity) - (b.size_bytes ?? Infinity));
          file = queued[0] ?? null;
        }
        if (!file) {
          return fail(
            "مفيش ملف رسمي/داخلي/مرخّص في الطابور للاختبار: اعمل Scan Now الأول، واتأكد إن فيه ملف رسمي صغير في المجلد.",
            409
          );
        }
        const dryRun = body.dryRun !== false;
        const test = await processSingleFileTest(file, { dryRun });
        return NextResponse.json({ ok: true, action, test }, { headers: HEADERS });
      }
      case "scan_now": {
        if (!driveConfigured()) {
          return fail(`Drive مش مهيأ: ${driveConfigReport().summary}`, 409);
        }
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
        // لا تفعيل قبل مفاتيح Drive واختبار ملف رسمي صغير (يدويًا من اللوحة).
        if (!driveConfigured()) {
          return fail(`مش هنفعّل قبل ضبط Drive: ${driveConfigReport().summary}`, 409);
        }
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
          "action غير معروف: scan_now | pause | resume | retry_failed | enable | disable | test_connection | test_file.",
          400
        );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    return fail(message, 500);
  }
}
