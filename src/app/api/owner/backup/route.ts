import { z } from "zod";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApiActor } from "@/lib/owner-ops";
import { manifestTotals, SENSITIVE_BACKUP_TABLES } from "@/lib/backup-core";
import {
  advanceBackupVerify,
  advanceDatabaseBackup,
  listBackupManifests,
} from "@/lib/db-backup";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * النسخ الاحتياطي المجزأ والتصدير الآمن.
 * - GET ?entity=... : تصدير CSV بأعمدة آمنة صريحة (من غير هواتف/أسرار).
 * - GET ?view=status : حالة أحدث النسخ وجداولها (أعداد وحالة فقط، بلا صفوف).
 * - POST action=run : بدء/استئناف نسخة شاملة وتقديمها ميزانية واحدة؛
 *   الواجهة تكرر الاستدعاء لحد الاكتمال وتقدر توقف في أي وقت.
 * - POST action=verify : تحقق مجزأ (بصمات + فك + عدّ) من آخر نسخة مكتملة.
 * مفيش استعادة من هنا: الاستعادة إجراء خارجي محتاج موافقة صريحة.
 */

const EXPORTS: Record<
  string,
  { table: string; columns: string; headers: string[]; orderBy: string; filename: string }
> = {
  teachers: {
    table: "teachers",
    columns: "id, name, subject, subscription_status, created_at",
    headers: ["المعرّف", "الاسم", "المادة", "حالة الاشتراك", "تاريخ الإنشاء"],
    orderBy: "created_at",
    filename: "teachers.csv",
  },
  student_profiles: {
    table: "student_profiles",
    columns: "user_id, full_name, study_language, country, created_at",
    headers: ["معرّف المستخدم", "الاسم", "لغة الدراسة", "الدولة", "تاريخ الإنشاء"],
    orderBy: "created_at",
    filename: "student-profiles.csv",
  },
  students: {
    table: "students",
    columns: "id, teacher_id, group_id, student_code, name, is_active, created_at",
    headers: ["المعرّف", "معرّف المدرس", "معرّف المجموعة", "كود الطالب", "الاسم", "نشط", "تاريخ الإنشاء"],
    orderBy: "created_at",
    filename: "teacher-students.csv",
  },
  subjects: {
    table: "subjects",
    columns: "id, name, language, is_active, sort_order, created_at",
    headers: ["المعرّف", "الاسم", "اللغة", "نشطة", "الترتيب", "تاريخ الإنشاء"],
    orderBy: "sort_order",
    filename: "subjects.csv",
  },
  books: {
    table: "source_books",
    columns: "name, kind, serving, license_status",
    headers: ["اسم الكتاب/المصدر", "النوع", "يُخدم للطلاب", "حالة الترخيص"],
    orderBy: "name",
    filename: "source-books.csv",
  },
};

export async function GET(request: Request) {
  const { denied, actorId } = await guardOwnerApiActor(request, "backup.manage");
  if (denied || !actorId) return denied ?? ownerJson({ error: "غير مصرح." }, 403);

  const params = new URL(request.url).searchParams;
  if (params.get("view") === "status") {
    const manifests = await listBackupManifests(10);
    return ownerJson({
      ok: true,
      runs: manifests.map((manifest) => ({
        run_id: manifest.runId,
        scope: manifest.scope,
        status: manifest.status,
        inventory_source: manifest.inventorySource,
        created_at: manifest.createdAt,
        updated_at: manifest.updatedAt,
        finished_at: manifest.finishedAt,
        totals: manifestTotals(manifest),
        verify: {
          status: manifest.verify.status,
          checked_parts: manifest.verify.checkedParts,
          checked_rows: manifest.verify.checkedRows,
          error: manifest.verify.error,
          finished_at: manifest.verify.finishedAt,
        },
        // أسماء وأعداد وحالة فقط — صفوف الجداول الحساسة لا تخرج من الباكت.
        tables: manifest.tables.map((table) => ({
          table: table.table,
          status: table.status,
          rows: table.rows,
          estimated_rows: table.estimatedRows,
          parts: table.parts.length,
          sensitive: SENSITIVE_BACKUP_TABLES.has(table.table),
          error: table.error,
        })),
      })),
    });
  }

  const entity = cleanParam(params.get("entity") ?? undefined, 40);
  const config = EXPORTS[entity];
  if (!config) return ownerJson({ error: "كيان التصدير مش معروف." }, 400);

  const admin = createAdminClient();
  const { data, error } = await anyTable(admin, config.table)
    .select(config.columns)
    .order(config.orderBy, { ascending: true })
    .limit(5000)
    .abortSignal(ownerTimeout(10000));
  if (error) return ownerJson({ error: "مقدرناش نقرا البيانات للتصدير." }, 500);

  const keys = config.columns.split(",").map((key) => key.trim());
  const rows = ((data ?? []) as Record<string, unknown>[]).map((row) =>
    keys.map((key) => {
      const value = row[key];
      if (value === null || value === undefined) return null;
      if (typeof value === "boolean") return value ? "نعم" : "لا";
      return String(value);
    })
  );

  await auditOwnerAction({
    action: "owner.backup.export",
    entityType: config.table,
    actorId,
    details: { entity, rows: rows.length, columns: keys },
  });
  return csvResponse(config.filename, config.headers, rows);
}

const bodySchema = z.object({
  action: z.enum(["run", "verify"]),
  force_new: z.boolean().optional(),
  run_id: z.string().max(80).optional(),
});

export async function POST(request: Request) {
  const { denied, actorId } = await guardOwnerApiActor(request, "backup.manage");
  if (denied || !actorId) return denied ?? ownerJson({ error: "غير مصرح." }, 403);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return ownerJson({ error: "الإجراء مش معروف." }, 400);

  if (parsed.data.action === "run") {
    try {
      const result = await advanceDatabaseBackup({ forceNew: parsed.data.force_new });
      await auditOwnerAction({
        action: "owner.backup.run",
        entityType: "db_backup",
        entityId: result.runId,
        actorId,
        outcome: result.error ? "failure" : "success",
        details: {
          status: result.status,
          complete: result.complete,
          tables: result.tables,
          tables_done: result.tablesDone,
          tables_failed: result.tablesFailed,
          rows: result.rows,
          bytes: result.bytes,
          current_table: result.currentTable,
          error: result.error,
        },
      });
      return ownerJson({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "فشل غير معروف";
      await auditOwnerAction({
        action: "owner.backup.run",
        entityType: "db_backup",
        actorId,
        outcome: "failure",
        details: { reason: message },
      });
      return ownerJson({ error: `النسخة فشلت: ${message}` }, 500);
    }
  }

  try {
    const check = await advanceBackupVerify({ runId: parsed.data.run_id });
    await auditOwnerAction({
      action: "owner.backup.verify",
      entityType: "db_backup",
      entityId: check.runId,
      actorId,
      outcome: check.status === "failed" ? "failure" : "success",
      details: {
        status: check.status,
        checked_parts: check.checkedParts,
        total_parts: check.totalParts,
        checked_rows: check.checkedRows,
        error: check.error,
      },
    });
    return ownerJson({ ok: true, ...check });
  } catch (error) {
    const message = error instanceof Error ? error.message : "فشل غير معروف";
    await auditOwnerAction({
      action: "owner.backup.verify",
      entityType: "db_backup",
      actorId,
      outcome: "failure",
      details: { reason: message },
    });
    return ownerJson({ error: `التحقق فشل: ${message}` }, 500);
  }
}
