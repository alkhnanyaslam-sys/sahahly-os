import { z } from "zod";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApi } from "@/lib/owner-ops";
import { BACKUP_TABLES, latestBackup, runDatabaseBackup, verifyBackup } from "@/lib/db-backup";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * النسخ الاحتياطي والتصدير الآمن.
 * - GET ?entity=... : تصدير CSV بأعمدة آمنة صريحة (من غير هواتف/أسرار).
 * - POST action=run : تشغيل نسخة كاملة الآن بنفس آلية الكرون اليومي.
 * - POST action=verify : تنزيل آخر نسخة وفكّها والتحقق إنها بتتقرأ.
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
  const denied = await guardOwnerApi(request, "backup.manage");
  if (denied) return denied;

  const entity = cleanParam(new URL(request.url).searchParams.get("entity") ?? undefined, 40);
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
    details: { entity, rows: rows.length, columns: keys },
  });
  return csvResponse(config.filename, config.headers, rows);
}

const bodySchema = z.object({ action: z.enum(["run", "verify"]) });

export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, "backup.manage");
  if (denied) return denied;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return ownerJson({ error: "الإجراء مش معروف." }, 400);

  if (parsed.data.action === "run") {
    try {
      const result = await runDatabaseBackup();
      await auditOwnerAction({
        action: "owner.backup.run",
        entityType: "db_backup",
        entityId: result.file,
        details: { tables: result.tables, rows: result.rows, bytes: result.bytes, pruned: result.pruned.length },
      });
      return ownerJson({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "فشل غير معروف";
      await auditOwnerAction({
        action: "owner.backup.run",
        entityType: "db_backup",
        outcome: "failure",
        details: { reason: message },
      });
      return ownerJson({ error: `النسخة فشلت: ${message}` }, 500);
    }
  }

  // verify: آخر نسخة موجودة فعلًا في المخزن.
  try {
    const latest = await latestBackup();
    if (!latest) return ownerJson({ error: "مفيش أي نسخة محفوظة لسه عشان نتحقق منها." }, 404);
    const check = await verifyBackup(latest.name);
    await auditOwnerAction({
      action: "owner.backup.verify",
      entityType: "db_backup",
      entityId: latest.name,
      details: { lines: check.lines, bytes: check.bytes, tables: Object.keys(check.tables).length },
    });
    return ownerJson({
      ok: true,
      file: check.file,
      bytes: check.bytes,
      lines: check.lines,
      tables_in_backup: Object.keys(check.tables).length,
      tables_expected: BACKUP_TABLES.length,
      per_table: check.tables,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "فشل غير معروف";
    await auditOwnerAction({
      action: "owner.backup.verify",
      entityType: "db_backup",
      outcome: "failure",
      details: { reason: message },
    });
    return ownerJson({ error: `التحقق فشل: ${message}` }, 500);
  }
}
