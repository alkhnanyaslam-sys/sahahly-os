import { gzipSync, gunzipSync } from "node:zlib";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * نسخة احتياطية يومية من قاعدة البيانات كاملة، بتتحفظ في Storage.
 *
 * السبب: في 19 ديسمبر 2026 اتمسحت بيانات قاعدة البيانات من لوحة Supabase،
 * والمشروع مكانش فيه أي باكاب (الخطة المجانية مفيهاش نسخ احتياطي)، فمكانش
 * فيه أي طريق للرجوع. الملفات في Storage فضلت سليمة، فالحل هنا إن النسخة
 * تتحفظ في نفس المكان اللي فضل سليم.
 *
 * الشكل: ملف واحد مضغوط، كل سطر فيه {"table": "...", "row": {...}}،
 * واسم الملف فيه التاريخ والوقت، ومفيش نسخة بتتكتب فوق نسخة.
 */

export const BACKUP_BUCKET = "db-backups";
const PAGE_SIZE = 1000;
const KEEP = 30;

/**
 * قائمة جداول الـpublic. لازم تتحدّث مع أي migration بيضيف جدول جديد،
 * وأي جدول مش موجود هنا مش هيتحفظ.
 */
export const BACKUP_TABLES = [
  "account_entitlements",
  "admin_audit_log",
  "assessments",
  "assistants",
  "attendance",
  "broadcasts",
  "education_grades",
  "education_stages",
  "education_systems",
  "education_tracks",
  "enrollment_requests",
  "group_invites",
  "groups",
  "login_attempts",
  "notification_reads",
  "notifications",
  "payments",
  "plans",
  "platform_admins",
  "platform_settings",
  "push_subscriptions",
  "question_grades",
  "quiz_answer_keys",
  "quiz_sessions",
  "rate_limit_hits",
  "student_exam_dates",
  "student_lessons",
  "student_materials",
  "student_mistakes",
  "student_profiles",
  "student_summaries",
  "students",
  "subject_grades",
  "subjects",
  "submissions",
  "subscription_events",
  "subscriptions",
  "support_tickets",
  "teacher_summaries",
  "teacher_whatsapp_settings",
  "teachers",
  "usage_counters",
  "whatsapp_logs",
] as const;

export interface BackupResult {
  file: string;
  tables: number;
  rows: number;
  bytes: number;
  pruned: string[];
}

async function ensureBucket() {
  const admin = createAdminClient();
  const { error } = await admin.storage.createBucket(BACKUP_BUCKET, { public: false });
  // موجود بالفعل = تمام، أي خطأ تاني بيطلع فوق.
  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw new Error(`تعذر تجهيز مخزن النسخ: ${error.message}`);
  }
  return admin;
}

function stamp(now: Date) {
  const iso = now.toISOString(); // 2026-12-19T15:04:05.000Z
  return iso.replace(/[:.]/g, "-").replace("T", "_").replace("Z", "");
}

export async function runDatabaseBackup(): Promise<BackupResult> {
  const admin = await ensureBucket();
  const lines: string[] = [];
  let rows = 0;
  const failed: string[] = [];

  for (const table of BACKUP_TABLES) {
    let from = 0;
    for (;;) {
      const { data, error } = await admin
        .from(table as never)
        .select("*")
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        failed.push(`${table}: ${error.message}`);
        break;
      }
      const page = (data ?? []) as Record<string, unknown>[];
      for (const row of page) {
        lines.push(JSON.stringify({ table, row }));
        rows += 1;
      }
      if (page.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
  }

  // لو جدول واحد فشل، النسخة مش كاملة، ومنسجلهاش كنسخة ناجحة.
  if (failed.length > 0) {
    throw new Error(`النسخة مش كاملة، جداول فشلت: ${failed.join(" | ")}`);
  }

  const body = gzipSync(Buffer.from(lines.join("\n"), "utf8"), { level: 9 });
  const file = `db-${stamp(new Date())}.ndjson.gz`;

  const { error: uploadError } = await admin.storage
    .from(BACKUP_BUCKET)
    .upload(file, body, { contentType: "application/gzip", upsert: false });

  if (uploadError) {
    throw new Error(`تعذر رفع النسخة: ${uploadError.message}`);
  }

  return { file, tables: BACKUP_TABLES.length, rows, bytes: body.byteLength, pruned: await prune() };
}

/** بيسيب آخر 30 نسخة وبيمسح الأقدم. */
export async function prune(): Promise<string[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  if (error) throw new Error(`تعذر قراءة قائمة النسخ: ${error.message}`);

  const names = (data ?? [])
    .map((item) => item.name)
    .filter((name) => name.startsWith("db-") && name.endsWith(".ndjson.gz"))
    .sort()
    .reverse();

  const old = names.slice(KEEP);
  if (old.length === 0) return [];

  const { error: removeError } = await admin.storage.from(BACKUP_BUCKET).remove(old);
  if (removeError) throw new Error(`تعذر مسح النسخ القديمة: ${removeError.message}`);
  return old;
}

/** آخر نسخة موجودة، لمعرفة إذا كانت النسخ واقفة من غير ما حد ياخد باله. */
export async function latestBackup(): Promise<{ name: string; createdAt: string | null } | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  if (error) throw new Error(error.message);
  const names = (data ?? [])
    .filter((item) => item.name.startsWith("db-") && item.name.endsWith(".ndjson.gz"))
    .map((item) => ({ name: item.name, createdAt: item.created_at ?? null }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  return names[0] ?? null;
}

/**
 * بيقرا النسخة اللي اترفعت تاني من المخزن ويفكها ويحلّل كل سطر،
 * عشان نتأكد إن النسخة اللي محفوظة بتقرأ فعلًا — مش بس إن الرفع رجّع نجاح.
 */
export async function verifyBackup(file: string): Promise<{
  file: string;
  bytes: number;
  lines: number;
  tables: Record<string, number>;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(file);
  if (error || !data) throw new Error(`تعذر تنزيل النسخة للتحقق: ${error?.message ?? "ملف مش موجود"}`);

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
