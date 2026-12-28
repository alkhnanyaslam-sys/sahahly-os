import { createHash, randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { createAdminClient } from "@/lib/supabase/server";
import {
  BACKUP_LEASE_MS,
  BACKUP_PAGE_DELAY_MS,
  BACKUP_PAGE_SIZE,
  FALLBACK_BACKUP_TABLES,
  countPartLines,
  emptyVerify,
  fallbackSpecs,
  isSafeTableName,
  manifestPath,
  manifestTotals,
  newManifest,
  orderedParts,
  partPath,
  type BackupManifest,
  type BackupTableSpec,
  type BackupTableState,
} from "@/lib/backup-core";

/**
 * نسخة احتياطية مجزأة قابلة للإيقاف والاستئناف من كل جداول public الحية
 * (بما فيها question_bank)، بتتحفظ في باكت Storage خاص.
 *
 * ليه مجزأة: النسخة القديمة كانت ملفًا واحدًا في الذاكرة وقائمة جداول
 * ثابتة ناقصة (بنك الأسئلة نفسه مكانش فيها)، ومع ~139 ألف سؤال كانت
 * هتعلّق/تقع. دلوقتي:
 * - الجرد حي من backup_table_inventory() (migration 050) فأي جدول جديد
 *   يدخل تلقائيًا؛ والقائمة الاحتياطية في backup-core لو الدالة لسه مش موجودة.
 * - كل استدعاء يعالج ميزانية وقت (~45 ثانية) بصفحة 500 صف وتهدئة بين
 *   الصفحات، ويحفظ manifest، فالإيقاف/الفشل يُستأنف من آخر جزء.
 * - كل جزء gzip + بصمة sha256 في الـmanifest، والتحقق مجزأ بنفس الأسلوب.
 * - أي خطأ عابر (تشبع/مهلة/5xx) يوقف التقدم فورًا (paused) بدل الضغط
 *   على قاعدة مشبعة؛ والجدول الفاشل نهائيًا يبان في الحالة ولا يُخفى.
 * - صفوف الجداول الحساسة (إعدادات/هواتف/رموز) لا تخرج من الباكت الخاص
 *   أبدًا: الواجهات ترى أسماء جداول وأعدادًا وحالة فقط.
 *
 * مش مشمول (بصراحة): auth.users وكلمات السر، وملفات Storage نفسها،
 * والـviews (تُبنى من الجداول). الاستعادة إجراء خارجي بموافقة صريحة.
 */

export const BACKUP_BUCKET = "db-backups";
/** توافق خلفي: القائمة الاحتياطية المعروفة (الجرد الحي هو الأساس). */
export const BACKUP_TABLES = FALLBACK_BACKUP_TABLES;
const KEEP_LEGACY = 30;
const KEEP_RUNS = 14;
const DEFAULT_BUDGET_MS = 45_000;
const PAGE_TIMEOUT_MS = 15_000;

export interface BackupProgress {
  runId: string;
  scope: "full" | "scoped";
  status: BackupManifest["status"] | "busy";
  complete: boolean;
  tables: number;
  tablesDone: number;
  tablesFailed: number;
  rows: number;
  bytes: number;
  parts: number;
  inventorySource: "rpc" | "fallback";
  currentTable: string | null;
  error: string | null;
}

/** توافق مع مستدعين قدامى (كرون/واجهة قبل التجزئة). */
export interface BackupResult extends BackupProgress {
  file: string;
  pruned: string[];
}

type Admin = ReturnType<typeof createAdminClient>;

/**
 * مخزن النسخ لازم يكون private قبل أي كتابة، في كل تشغيل.
 * باكت موجود من قبل (أو اتقلب public بعدين) كان بيعدي من غير فحص،
 * والنسخة فيها إعدادات وهواتف ورموز. لو مش قادرين نثبت إنه private
 * بنرفض — مفيش كتابة على أمل.
 */
async function ensureBucket(admin: Admin) {
  const existing = await admin.storage.getBucket(BACKUP_BUCKET);
  if (existing.data) {
    if (existing.data.public !== false) {
      throw new Error(`مخزن النسخ ${BACKUP_BUCKET} مش private — رفض كتابة النسخة.`);
    }
    return;
  }
  const { error } = await admin.storage.createBucket(BACKUP_BUCKET, { public: false });
  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw new Error(`تعذر تجهيز مخزن النسخ: ${error.message}`);
  }
  const verify = await admin.storage.getBucket(BACKUP_BUCKET);
  if (!verify.data || verify.data.public !== false) {
    throw new Error(`تعذر إثبات أن مخزن النسخ ${BACKUP_BUCKET} private — رفض كتابة النسخة.`);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMissingTableError(message: string): boolean {
  return /does not exist|not found in the schema cache|PGRST205|42P01/i.test(message);
}

async function saveManifest(admin: Admin, manifest: BackupManifest): Promise<void> {
  manifest.updatedAt = new Date().toISOString();
  const { error } = await admin.storage
    .from(BACKUP_BUCKET)
    .upload(manifestPath(manifest.runId), Buffer.from(JSON.stringify(manifest), "utf8"), {
      contentType: "application/json",
      upsert: true,
    });
  if (error) throw new Error(`تعذر حفظ حالة النسخة: ${error.message}`);
}

const RUN_ID = /^[0-9]{8}-[0-9]{6}-[a-z0-9-]{6,40}$/;

export async function loadManifest(admin: Admin, runId: string): Promise<BackupManifest | null> {
  if (!RUN_ID.test(runId)) return null;
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(manifestPath(runId));
  if (error || !data) return null;
  try {
    const parsed = JSON.parse(await data.text()) as BackupManifest;
    return parsed.version === 2 && parsed.runId === runId ? parsed : null;
  } catch {
    return null;
  }
}

/** أحدث الـmanifests (الأحدث أولًا) من غير أي بيانات صفوف. */
export async function listBackupManifests(limit = 20): Promise<BackupManifest[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("runs", { limit: 200 });
  if (error || !data) return [];
  const runIds = data
    .map((item) => item.name)
    .filter((name) => RUN_ID.test(name))
    .sort()
    .reverse()
    .slice(0, limit);
  const manifests: BackupManifest[] = [];
  for (const runId of runIds) {
    const manifest = await loadManifest(admin, runId);
    if (manifest) manifests.push(manifest);
  }
  return manifests;
}

async function inventorySpecs(
  admin: Admin,
  only?: string[]
): Promise<{ specs: BackupTableSpec[]; source: "rpc" | "fallback" }> {
  try {
    // eslint-disable-next-line
    const { data, error } = await (admin as any).rpc("backup_table_inventory");
    if (!error && Array.isArray(data) && data.length > 0) {
      const specs = (data as Record<string, unknown>[])
        .map((row) => ({
          table: String(row.table_name ?? ""),
          pkColumns: Array.isArray(row.pk_columns) ? row.pk_columns.map(String) : [],
          estimatedRows:
            row.estimated_rows === null || row.estimated_rows === undefined
              ? null
              : Number(row.estimated_rows),
        }))
        .filter((spec) => isSafeTableName(spec.table))
        .filter((spec) => !only || only.includes(spec.table));
      if (specs.length > 0) return { specs, source: "rpc" };
    }
  } catch {
    // الدالة لسه ما اتطبقتش — القائمة الاحتياطية تحت.
  }
  return { specs: fallbackSpecs(only), source: "fallback" };
}

function progressOf(manifest: BackupManifest, error: string | null = null): BackupProgress {
  const totals = manifestTotals(manifest);
  const current = manifest.tables.find(
    (table) => table.status === "running" || table.status === "pending"
  );
  return {
    runId: manifest.runId,
    scope: manifest.scope,
    status: manifest.status,
    complete: manifest.status === "complete",
    tables: totals.tables,
    tablesDone: totals.tablesDone,
    tablesFailed: totals.tablesFailed,
    rows: totals.rows,
    bytes: totals.bytes,
    parts: totals.parts,
    inventorySource: manifest.inventorySource,
    currentTable: manifest.status === "complete" ? null : (current?.table ?? null),
    error: error ?? manifest.error ?? null,
  };
}

async function fetchPage(admin: Admin, table: BackupTableState): Promise<Record<string, unknown>[]> {
  // eslint-disable-next-line
  let query = (admin as any).from(table.table).select("*");
  if (table.pkColumns.length === 1) {
    const pk = table.pkColumns[0];
    query = query.order(pk, { ascending: true });
    if (table.cursor !== null) query = query.gt(pk, table.cursor);
    query = query.limit(BACKUP_PAGE_SIZE);
  } else {
    for (const column of table.pkColumns) query = query.order(column, { ascending: true });
    query = query.range(table.offset, table.offset + BACKUP_PAGE_SIZE - 1);
  }
  const { data, error } = await query.abortSignal(AbortSignal.timeout(PAGE_TIMEOUT_MS));
  if (error) throw new Error(error.message ?? "قراءة الجدول فشلت");
  return (data ?? []) as Record<string, unknown>[];
}

/**
 * يبدأ نسخة جديدة أو يستأنف آخر نسخة غير مكتملة من نفس النطاق،
 * ويقدّمها لحد ميزانية الوقت. آمن للاستدعاء المتكرر (واجهة/كرون).
 */
export async function advanceDatabaseBackup(options?: {
  budgetMs?: number;
  /** جداول محددة فقط (نسخة منطقية قبل migration مثلًا). */
  onlyTables?: string[];
  /** بدء نسخة جديدة حتى لو فيه غير مكتملة (القديمة تفضل قابلة للاستئناف). */
  forceNew?: boolean;
}): Promise<BackupProgress> {
  const admin = createAdminClient();
  await ensureBucket(admin);
  const budgetMs = Math.min(Math.max(options?.budgetMs ?? DEFAULT_BUDGET_MS, 5_000), 55_000);
  const deadline = Date.now() + budgetMs;
  const scope = options?.onlyTables?.length ? "scoped" : "full";

  let manifest: BackupManifest | null = null;
  if (!options?.forceNew) {
    const existing = await listBackupManifests(10);
    manifest =
      existing.find(
        (item) =>
          item.scope === scope &&
          (item.status === "running" || item.status === "paused") &&
          (scope === "full" ||
            item.tables
              .map((table) => table.table)
              .sort()
              .join(",") === [...(options?.onlyTables ?? [])].sort().join(","))
      ) ?? null;
  }

  if (!manifest) {
    const { specs, source } = await inventorySpecs(admin, options?.onlyTables);
    if (specs.length === 0) throw new Error("مفيش جداول معروفة للنسخ.");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const runId = `${stamp}-${randomUUID().slice(0, 8)}`;
    manifest = newManifest(runId, scope, specs, source);
    await saveManifest(admin, manifest);
  }

  if (manifest.status === "complete" || manifest.status === "failed") {
    return progressOf(manifest);
  }
  if (manifest.leaseUntil && new Date(manifest.leaseUntil).getTime() > Date.now()) {
    return { ...progressOf(manifest), status: "busy" };
  }

  manifest.status = "running";
  manifest.leaseUntil = new Date(Date.now() + BACKUP_LEASE_MS).toISOString();
  await saveManifest(admin, manifest);

  let pauseError: string | null = null;
  try {
    for (const table of manifest.tables) {
      if (table.status === "done" || table.status === "failed") continue;
      table.status = "running";
      table.error = null;

      while (Date.now() < deadline) {
        let page: Record<string, unknown>[];
        try {
          page = await fetchPage(admin, table);
        } catch (error) {
          const message = error instanceof Error ? error.message : "خطأ غير معروف";
          if (
            /column .* does not exist|42703/i.test(message) &&
            table.pkColumns.length > 0 &&
            table.rows === 0
          ) {
            table.pkColumns = [];
            continue;
          }
          if (isMissingTableError(message) && manifest.inventorySource === "fallback") {
            table.status = "failed";
            table.error = "الجدول مش موجود في القاعدة الحية (قائمة احتياطية).";
            break;
          }
          // تشبع/مهلة/5xx: نقف فورًا ونستأنف بعدين، من غير ضغط إضافي.
          table.error = message;
          pauseError = `${table.table}: ${message}`;
          break;
        }

        if (page.length > 0) {
          const seq = table.parts.length;
          const ndjson = page.map((row) => JSON.stringify({ table: table.table, row })).join("\n");
          const body = gzipSync(Buffer.from(ndjson, "utf8"), { level: 6 });
          const path = partPath(manifest.runId, table.table, seq);
          const { error: uploadError } = await admin.storage
            .from(BACKUP_BUCKET)
            .upload(path, body, { contentType: "application/gzip", upsert: true });
          if (uploadError) {
            table.error = uploadError.message;
            pauseError = `${table.table}: ${uploadError.message}`;
            break;
          }
          table.parts.push({
            table: table.table,
            seq,
            path,
            rows: page.length,
            bytes: body.byteLength,
            sha256: createHash("sha256").update(body).digest("hex"),
          });
          table.rows += page.length;
          if (table.pkColumns.length === 1) {
            const last = page[page.length - 1][table.pkColumns[0]];
            table.cursor = typeof last === "string" || typeof last === "number" ? last : String(last);
          } else {
            table.offset += page.length;
          }
          await saveManifest(admin, manifest);
        }

        if (page.length < BACKUP_PAGE_SIZE) {
          table.status = "done";
          table.error = null;
          await saveManifest(admin, manifest);
          break;
        }
        if (Date.now() + BACKUP_PAGE_DELAY_MS < deadline) await sleep(BACKUP_PAGE_DELAY_MS);
      }

      if (pauseError) break;
      if (Date.now() >= deadline && table.status === "running") break;
    }
  } finally {
    const allSettled = manifest.tables.every(
      (table) => table.status === "done" || table.status === "failed"
    );
    manifest.leaseUntil = null;
    if (allSettled) {
      const anyFailed = manifest.tables.some((table) => table.status === "failed");
      // جرد احتياطي (RPC الجرد مش متاح) مبيثبتش إن مفيش جداول ناقصة:
      // نسخة كاملة النطاق من جرد احتياطي عمرها ما تُعلن complete،
      // حتى لو كل جداول القائمة نجحت. النسخة المحددة النطاق (scoped)
      // اكتمالها بالنسبة لجداولها المعلنة بس، فدي تعدي.
      const unprovenInventory =
        manifest.inventorySource === "fallback" && manifest.scope === "full";
      manifest.status = anyFailed || unprovenInventory ? "failed" : "complete";
      manifest.error = anyFailed
        ? "فيه جداول فشلت في النسخ."
        : unprovenInventory
          ? "الجرد الاحتياطي لا يثبت اكتمال الجداول (دالة الجرد غير متاحة) — النسخة غير مكتملة ولا تُعلن complete."
          : null;
      manifest.finishedAt = new Date().toISOString();
    } else {
      manifest.status = "paused";
    }
    await saveManifest(admin, manifest).catch(() => undefined);
  }

  if (manifest.status === "complete") {
    await pruneRuns().catch(() => undefined);
  }
  return progressOf(manifest, pauseError);
}

/** توافق خلفي: تقدّم واحد بميزانية، ويرجع ملخصًا بشكل النتيجة القديم. */
export async function runDatabaseBackup(): Promise<BackupResult> {
  const progress = await advanceDatabaseBackup();
  return { ...progress, file: manifestPath(progress.runId), pruned: [] };
}

/** يمسح أجزاء أقدم النسخ المكتملة بعد حد الاحتفاظ؛ غير المكتملة لا تُمس. */
export async function pruneRuns(): Promise<string[]> {
  const admin = createAdminClient();
  const manifests = await listBackupManifests(60);
  const complete = manifests.filter((item) => item.status === "complete" && item.scope === "full");
  const old = complete.slice(KEEP_RUNS);
  const removed: string[] = [];
  for (const manifest of old) {
    const paths = [...orderedParts(manifest).map((part) => part.path), manifestPath(manifest.runId)];
    for (let index = 0; index < paths.length; index += 100) {
      await admin.storage.from(BACKUP_BUCKET).remove(paths.slice(index, index + 100));
    }
    removed.push(manifest.runId);
  }
  return removed;
}

/** توافق خلفي: مسح ملفات النسخة القديمة أحادية الملف. */
export async function prune(): Promise<string[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  if (error) throw new Error(`تعذر قراءة قائمة النسخ: ${error.message}`);
  const names = (data ?? [])
    .map((item) => item.name)
    .filter((name) => name.startsWith("db-") && name.endsWith(".ndjson.gz"))
    .sort()
    .reverse();
  const old = names.slice(KEEP_LEGACY);
  if (old.length === 0) return [];
  const { error: removeError } = await admin.storage.from(BACKUP_BUCKET).remove(old);
  if (removeError) throw new Error(`تعذر مسح النسخ القديمة: ${removeError.message}`);
  return old;
}

/** آخر نسخة (مجزأة أولًا، ثم ملف قديم) لمعرفة إن النسخ واقفة. */
export async function latestBackup(): Promise<{
  name: string;
  createdAt: string | null;
  kind: "chunked" | "legacy";
  status?: string;
  rows?: number;
  tables?: number;
} | null> {
  const manifests = await listBackupManifests(10);
  const latest = manifests[0];
  if (latest) {
    const totals = manifestTotals(latest);
    return {
      name: latest.runId,
      createdAt: latest.finishedAt ?? latest.createdAt,
      kind: "chunked",
      status: latest.status,
      rows: totals.rows,
      tables: totals.tables,
    };
  }
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  if (error) throw new Error(error.message);
  const names = (data ?? [])
    .filter((item) => item.name.startsWith("db-") && item.name.endsWith(".ndjson.gz"))
    .map((item) => ({ name: item.name, createdAt: item.created_at ?? null }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  return names[0] ? { ...names[0], kind: "legacy" as const } : null;
}

export interface BackupVerifyProgress {
  runId: string;
  status: BackupManifest["verify"]["status"];
  complete: boolean;
  checkedParts: number;
  totalParts: number;
  checkedRows: number;
  perTable: Record<string, number>;
  error: string | null;
}

function verifyProgress(manifest: BackupManifest): BackupVerifyProgress {
  return {
    runId: manifest.runId,
    status: manifest.verify.status,
    complete: manifest.verify.status === "passed",
    checkedParts: manifest.verify.checkedParts,
    totalParts: orderedParts(manifest).length,
    checkedRows: manifest.verify.checkedRows,
    perTable: manifest.verify.perTable,
    error: manifest.verify.error,
  };
}

/**
 * تحقق مجزأ من نسخة مكتملة: ينزّل الأجزاء بالترتيب، يطابق بصمة sha256،
 * يفك الضغط ويعدّ الأسطر لكل جدول، ويقارن بالـmanifest في النهاية.
 */
export async function advanceBackupVerify(options?: {
  runId?: string;
  budgetMs?: number;
  restart?: boolean;
}): Promise<BackupVerifyProgress> {
  const admin = createAdminClient();
  await ensureBucket(admin);
  const budgetMs = Math.min(Math.max(options?.budgetMs ?? DEFAULT_BUDGET_MS, 5_000), 55_000);
  const deadline = Date.now() + budgetMs;

  let manifest: BackupManifest | null = null;
  if (options?.runId) {
    manifest = await loadManifest(admin, options.runId);
  } else {
    const manifests = await listBackupManifests(10);
    manifest = manifests.find((item) => item.status === "complete") ?? manifests[0] ?? null;
  }
  if (!manifest) throw new Error("مفيش نسخة مجزأة لسه عشان نتحقق منها.");
  if (manifest.status !== "complete") {
    throw new Error("النسخة لسه مش مكتملة، كمّلها الأول قبل التحقق.");
  }

  if (
    options?.restart ||
    manifest.verify.status === "failed" ||
    manifest.verify.status === "not_started"
  ) {
    manifest.verify = emptyVerify();
  }
  if (manifest.verify.status === "passed") return verifyProgress(manifest);
  manifest.verify.status = "running";
  manifest.verify.error = null;

  const parts = orderedParts(manifest);
  try {
    while (manifest.verify.nextPartIndex < parts.length && Date.now() < deadline) {
      const part = parts[manifest.verify.nextPartIndex];
      const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(part.path);
      if (error || !data) throw new Error(`تعذر تنزيل جزء ${part.path} للتحقق.`);
      const raw = Buffer.from(await data.arrayBuffer());
      const sha = createHash("sha256").update(raw).digest("hex");
      if (sha !== part.sha256) throw new Error(`بصمة جزء ${part.path} مش مطابقة للـmanifest.`);
      const lines = countPartLines(gunzipSync(raw).toString("utf8"), part.table);
      if (lines !== part.rows) {
        throw new Error(`عدد صفوف جزء ${part.path} (${lines}) غير المسجل (${part.rows}).`);
      }
      manifest.verify.perTable[part.table] = (manifest.verify.perTable[part.table] ?? 0) + lines;
      manifest.verify.checkedRows += lines;
      manifest.verify.checkedParts += 1;
      manifest.verify.nextPartIndex += 1;
      await saveManifest(admin, manifest);
    }
  } catch (error) {
    manifest.verify.status = "failed";
    manifest.verify.error = error instanceof Error ? error.message : "فشل غير معروف";
    manifest.verify.finishedAt = new Date().toISOString();
    await saveManifest(admin, manifest).catch(() => undefined);
    return verifyProgress(manifest);
  }

  if (manifest.verify.nextPartIndex >= parts.length) {
    const mismatched = manifest.tables.filter(
      (table) => (manifest.verify.perTable[table.table] ?? 0) !== table.rows
    );
    if (mismatched.length > 0) {
      manifest.verify.status = "failed";
      manifest.verify.error = `أعداد جداول مش مطابقة: ${mismatched.map((table) => table.table).join(", ")}`;
    } else {
      manifest.verify.status = "passed";
      manifest.verify.error = null;
    }
    manifest.verify.finishedAt = new Date().toISOString();
  }
  await saveManifest(admin, manifest);
  return verifyProgress(manifest);
}

/** توافق خلفي: تحقق من ملف النسخة القديمة أحادي الملف. */
export async function verifyBackup(file: string): Promise<{
  file: string;
  bytes: number;
  lines: number;
  tables: Record<string, number>;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(file);
  if (error || !data) {
    throw new Error(`تعذر تنزيل النسخة للتحقق: ${error?.message ?? "ملف مش موجود"}`);
  }
  const raw = Buffer.from(await data.arrayBuffer());
  const text = gunzipSync(raw).toString("utf8");
  const tables: Record<string, number> = {};
  let lines = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const parsed = JSON.parse(line) as { table?: string };
    if (!parsed.table) throw new Error("سطر في النسخة مش مظبوط: مفيش اسم جدول.");
    tables[parsed.table] = (tables[parsed.table] ?? 0) + 1;
    lines += 1;
  }
  return { file, bytes: raw.byteLength, lines, tables };
}
