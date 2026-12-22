/**
 * مسح Google Drive واكتشاف الجديد/المعدّل/المحذوف.
 *
 * - مسح كامل: listAllDriveFiles ومقارنة بالمعروف (md5 ثم version ثم
 *   modified_time). اللي اختفى من القائمة = source_available=false
 *   من غير حذف أسئلة ولا تغيير حالة نشر.
 * - مسح تزايدي: changes API بالتوكن المحفوظ في ingestion_settings؛
 *   من غير توكن بيقع على مسح كامل وبيحفظ توكن البداية للمرة الجاية.
 * - ملف جديد/معدّل قابل للخدمة حقوقيًا = QUEUED + مهمة extract.
 *   محجوز حقوقيًا أو نوع غير مدعوم = NEEDS_REVIEW من غير مهمة.
 * - منع التزامن بقفل ingestion_settings؛ المسح ما بيشتغلش لو النظام
 *   مقفول (enabled=false) أو موقوف (paused) إلا بـforce من المالك.
 */
import { randomUUID } from "node:crypto";
import {
  driveConfigured,
  driveFolderId,
  getDriveStartPageToken,
  isSupportedIngestionMime,
  listAllDriveChanges,
  listAllDriveFiles,
  DriveConfigError,
} from "./drive";
import { classifySource } from "./rights";
import {
  addLog,
  enqueueJob,
  getSettings,
  mapFilesByDriveId,
  markSourceUnavailable,
  releaseLock,
  tryAcquireLock,
  updateFile,
  updateSettings,
  upsertIngestionFile,
} from "./store";
import type { DriveFileMeta, IngestionFile, ScanResult } from "./types";

export interface RunScanOptions {
  mode?: "auto" | "full" | "incremental";
  /** تجاوز enabled/paused (زر scan_now عند المالك). القفل لا يُتجاوز. */
  force?: boolean;
}

function emptyResult(mode: ScanResult["mode"], startedAt: string, reason?: string): ScanResult {
  return {
    ok: mode !== "skipped",
    mode,
    reason,
    discovered: 0,
    changed: 0,
    unchanged: 0,
    queued: 0,
    needsReview: 0,
    sourceUnavailable: 0,
    startedAt,
    finishedAt: new Date().toISOString(),
  };
}

function hasChanged(existing: IngestionFile, meta: DriveFileMeta): boolean {
  if (meta.md5Checksum && existing.md5_checksum) {
    return meta.md5Checksum !== existing.md5_checksum;
  }
  if (meta.version && existing.drive_version) {
    return meta.version !== existing.drive_version;
  }
  if (meta.modifiedTime && existing.modified_time) {
    return new Date(meta.modifiedTime).getTime() !== new Date(existing.modified_time).getTime();
  }
  // مفيش بصمة مقارنة موثوقة: اعتبره معدّلًا، إعادة المعالجة آمنة بالبصمات.
  return true;
}

interface Tally {
  discovered: number;
  changed: number;
  unchanged: number;
  queued: number;
  needsReview: number;
}

/**
 * معالجة ملف واحد من Drive: جديد أو معدّل أو كما هو.
 * التصنيف الحقوقي اليدوي السابق (rights_note يبدأ بـmanual:) لا يُدهس
 * بإعادة التصنيف التلقائي عند تعديل الملف.
 */
async function ingestMeta(
  meta: DriveFileMeta,
  existing: IngestionFile | undefined,
  tally: Tally
): Promise<void> {
  if (existing && !hasChanged(existing, meta)) {
    tally.unchanged += 1;
    if (!existing.source_available || existing.name !== meta.name) {
      await updateFile(existing.id, {
        source_available: true,
        name: meta.name,
        last_seen_at: new Date().toISOString(),
      });
    }
    return;
  }

  const isNew = !existing;
  if (isNew) tally.discovered += 1;
  else tally.changed += 1;

  const manualRights =
    existing && (existing.rights_note ?? "").startsWith("manual:")
      ? existing.rights_status
      : null;
  const classification = classifySource({ name: meta.name, hint: manualRights ?? undefined });
  const supported = isSupportedIngestionMime(meta.mimeType);
  const servable = classification.servable && supported;
  const status = servable ? "QUEUED" : "NEEDS_REVIEW";
  const note = supported
    ? classification.reason
    : `نوع ملف غير مدعوم للاستخراج (${meta.mimeType}): محجوز للمراجعة.`;

  const file = await upsertIngestionFile({
    meta,
    status,
    rightsStatus: classification.rightsStatus,
    rightsNote: manualRights ? existing?.rights_note : note,
  });

  if (servable) {
    await enqueueJob(file.id, "extract");
    tally.queued += 1;
  } else {
    tally.needsReview += 1;
  }
  await addLog({
    level: servable ? "info" : "warn",
    message: isNew
      ? `ملف جديد من Drive: ${meta.name} (${classification.rightsStatus})`
      : `ملف معدّل في Drive: ${meta.name} (${classification.rightsStatus})`,
    fileId: file.id,
    meta: { driveFileId: meta.id, status, rights: classification.rightsStatus },
  });
}

async function fullScan(tally: Tally): Promise<{ sourceUnavailable: number }> {
  const [metas, known] = await Promise.all([listAllDriveFiles(), mapFilesByDriveId()]);
  const seen = new Set<string>();
  for (const meta of metas) {
    seen.add(meta.id);
    await ingestMeta(meta, known.get(meta.id), tally);
  }
  const missing = [...known.values()]
    .filter((file) => file.source_available && !seen.has(file.drive_file_id))
    .map((file) => file.drive_file_id);
  const sourceUnavailable = await markSourceUnavailable(missing);
  if (sourceUnavailable > 0) {
    await addLog({
      level: "warn",
      message: `${sourceUnavailable} ملف اختفى من Drive: source_available=false (الأسئلة المنشورة كما هي).`,
      meta: { driveFileIds: missing },
    });
  }
  return { sourceUnavailable };
}

async function incrementalScan(
  token: string,
  tally: Tally
): Promise<{ sourceUnavailable: number; newToken: string | null }> {
  const known = await mapFilesByDriveId();
  const folderId = driveFolderId();
  const { changes, newStartPageToken } = await listAllDriveChanges(token);
  const removedIds: string[] = [];

  for (const change of changes) {
    const existing = known.get(change.fileId);
    if (change.removed || !change.file || change.file.trashed) {
      if (existing?.source_available) removedIds.push(change.fileId);
      continue;
    }
    // حصر المجلد: تغيير برّه المجلد وملف غير معروف = مش بتاعنا.
    if (folderId && !existing && !change.file.parents.includes(folderId)) continue;
    await ingestMeta(change.file, existing, tally);
  }

  const sourceUnavailable = await markSourceUnavailable(removedIds);
  if (sourceUnavailable > 0) {
    await addLog({
      level: "warn",
      message: `${sourceUnavailable} ملف اتحذف/اتنقل للمهملات في Drive: source_available=false (الأسئلة المنشورة كما هي).`,
      meta: { driveFileIds: removedIds },
    });
  }
  return { sourceUnavailable, newToken: newStartPageToken };
}

/**
 * نقطة دخول المسح (cron + زر المالك). لا ترمي عند التخطي المشروع
 * (مقفول/موقوف/قفل مشغول) — بترجع mode=skipped مع السبب. أخطاء Drive
 * والقاعدة بترمي بعد تسجيلها، عشان الـcron يبان أحمر مش صامت.
 */
export async function runScan(options: RunScanOptions = {}): Promise<ScanResult> {
  const startedAt = new Date().toISOString();

  if (!driveConfigured()) {
    throw new DriveConfigError(
      "Google Drive مش مضبوط: عيّن GOOGLE_DRIVE_ACCESS_TOKEN أو متغيرات GOOGLE_OAUTH_* (انظر env.example)."
    );
  }

  const settings = await getSettings();
  if (!options.force && !settings.enabled) {
    return emptyResult("skipped", startedAt, "النظام مقفول (enabled=false).");
  }
  if (!options.force && settings.paused) {
    return emptyResult("skipped", startedAt, "النظام موقوف مؤقتًا (paused=true).");
  }

  const lockOwner = `scan:${randomUUID()}`;
  if (!(await tryAcquireLock(lockOwner))) {
    return emptyResult("skipped", startedAt, "فيه عملية ingestion شغالة دلوقتي (القفل مشغول).");
  }

  const tally: Tally = { discovered: 0, changed: 0, unchanged: 0, queued: 0, needsReview: 0 };
  try {
    const wantIncremental =
      options.mode === "incremental" ||
      (options.mode !== "full" && Boolean(settings.drive_changes_token));

    let mode: "full" | "incremental";
    let sourceUnavailable = 0;
    let newToken: string | null = settings.drive_changes_token;

    if (wantIncremental && settings.drive_changes_token) {
      mode = "incremental";
      const outcome = await incrementalScan(settings.drive_changes_token, tally);
      sourceUnavailable = outcome.sourceUnavailable;
      newToken = outcome.newToken ?? newToken;
    } else {
      mode = "full";
      // توكن البداية قبل المسح الكامل: أي تغيير أثناء المسح يتلقط تزايديًا بعده.
      newToken = await getDriveStartPageToken().catch(() => settings.drive_changes_token);
      const outcome = await fullScan(tally);
      sourceUnavailable = outcome.sourceUnavailable;
    }

    const finishedAt = new Date();
    await updateSettings({
      drive_changes_token: newToken,
      last_scan_at: finishedAt.toISOString(),
      next_scan_at: new Date(
        finishedAt.getTime() + settings.interval_minutes * 60_000
      ).toISOString(),
    });
    await addLog({
      message: `مسح ${mode === "full" ? "كامل" : "تزايدي"} خلص: جديد ${tally.discovered}، معدّل ${tally.changed}، طابور ${tally.queued}، مراجعة ${tally.needsReview}.`,
      meta: { mode, ...tally, sourceUnavailable },
    });

    return {
      ok: true,
      mode,
      ...tally,
      sourceUnavailable,
      startedAt,
      finishedAt: finishedAt.toISOString(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    await addLog({ level: "error", message: `المسح فشل: ${message}` }).catch(() => undefined);
    throw error;
  } finally {
    await releaseLock(lockOwner).catch(() => undefined);
  }
}

