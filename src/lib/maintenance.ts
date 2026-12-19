import { createAdminClient } from "@/lib/supabase/server";

/**
 * صيانة دورية: بتتنادى من طابور المراجعة ومن المهمة اليومية.
 *
 * 1) ورقة اتصححت آليًا وماخلصتش (pending_ai) بتتحوّل مراجعة يدوية برسالة
 *    المدرس يفهمها، بدل ما تفضل معلّقة في النص من غير درجة ومن غير سبب.
 * 2) ملفات اترفعت ومحدش عمل بيها تسليم (رفع اتقطع في النص) بتتمسح بعد يوم.
 */

const RAW_BUCKET = "raw-submissions";
/** مخازن مفاتيحها معرّف مدرس: لو المدرس نفسه اتمسح، ملفاته بقت يتيمة. */
const TEACHER_BUCKETS = ["mark-schemes", "graded-pdfs", "paper-transcripts", "payment-proofs"];
const STALE_AFTER_MINUTES = 15;
const ORPHAN_AFTER_HOURS = 24;

export async function sweepStaleSubmissions(): Promise<number> {
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_AFTER_MINUTES * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("submissions")
    .update({
      status: "needs_review",
      ai_feedback_summary:
        "التصحيح الآلي ماخلصش في الوقت المتوقع. الورقة محتاجة مراجعة يدوية عشان الدرجة تطلع صح.",
    })
    .eq("status", "pending_ai")
    .lt("submitted_at", cutoff)
    .select("id");

  if (error) throw new Error(`تعذر تحويل الأوراق المعلّقة: ${error.message}`);
  return data?.length ?? 0;
}

export interface OrphanSweep {
  scanned: number;
  removed: string[];
  keptReferenced: number;
}

/** ملفات في مجلد التسليمات مفيش أي تسليم بيشاور عليها، وأقدم من يوم. */
export async function removeOrphanUploads(): Promise<OrphanSweep> {
  const admin = createAdminClient();

  const { data: submissions, error: submissionsError } = await admin
    .from("submissions")
    .select("raw_files_urls");
  if (submissionsError) throw new Error(`تعذر قراءة التسليمات: ${submissionsError.message}`);

  const referenced = new Set<string>();
  for (const row of submissions ?? []) {
    const urls = (row as { raw_files_urls?: string[] | null }).raw_files_urls ?? [];
    for (const url of urls) referenced.add(url);
  }

  // بنقرا المجلدات بمستوى واحد: {student_id}/{assessment_id}/{file}
  const { data: folders, error: foldersError } = await admin.storage
    .from(RAW_BUCKET)
    .list("", { limit: 1000 });
  if (foldersError) throw new Error(`تعذر قراءة مجلدات التسليم: ${foldersError.message}`);

  const cutoff = Date.now() - ORPHAN_AFTER_HOURS * 60 * 60 * 1000;
  const removed: string[] = [];
  let scanned = 0;
  let keptReferenced = 0;

  for (const studentFolder of folders ?? []) {
    if (!studentFolder.name) continue;
    const { data: assessments } = await admin.storage
      .from(RAW_BUCKET)
      .list(studentFolder.name, { limit: 1000 });
    for (const assessmentFolder of assessments ?? []) {
      const prefix = `${studentFolder.name}/${assessmentFolder.name}`;
      const { data: files } = await admin.storage.from(RAW_BUCKET).list(prefix, { limit: 1000 });
      for (const file of files ?? []) {
        const path = `${prefix}/${file.name}`;
        scanned += 1;
        if (referenced.has(path)) {
          keptReferenced += 1;
          continue;
        }
        const createdAt = file.created_at ? Date.parse(file.created_at) : NaN;
        if (!Number.isFinite(createdAt) || createdAt > cutoff) continue;
        const { error: removeError } = await admin.storage.from(RAW_BUCKET).remove([path]);
        if (!removeError) removed.push(path);
      }
    }
  }

  return { scanned, removed, keptReferenced };
}


export interface OwnerlessSweep {
  removed: string[];
  scanned: number;
}

/**
 * ملفات مالكها مش موجود خلاص: مجلد طالب مش في جدول الطلاب، أو مجلد مدرس مش في
 * جدول المدرسين. دي بتتمسح فورًا، مش بعد يوم، لأن مفيش حساب هيرجع يفتحها.
 *
 * مالك ورقة مرفوعة ممكن يكون:
 * - صف طالب عند مدرس (جدول students)، أو
 * - طالب سجّل بنفسه على المنصة (صف في student_profiles ومش بالضرورة في students).
 * الاتنين مالكين، ولو اتأخد بالجدول الأول بس، ملفات الطالب اللي سجّل بنفسه
 * تتحسب يتيمة وتتمسح وهو لسه بيستخدمها.
 */
export async function removeOwnerlessFiles(): Promise<OwnerlessSweep> {
  const admin = createAdminClient();
  const removed: string[] = [];
  let scanned = 0;

  const { data: studentRows } = await admin.from("students").select("id");
  const studentIds = new Set((studentRows ?? []).map((r) => (r as { id: string }).id));

  // الطالب اللي سجّل بنفسه: معرّفه user_id في student_profiles، ومفيش صف ليه
  // في جدول المدرّس. من غيره ملفاته هتتمسح وهي شغالة.
  const { data: profileRows } = await admin.from("student_profiles").select("user_id");
  for (const row of profileRows ?? []) {
    const ownerId = (row as { user_id: string | null }).user_id;
    if (ownerId) studentIds.add(ownerId);
  }

  const { data: teacherRows } = await admin.from("teachers").select("id");
  const teacherIds = new Set((teacherRows ?? []).map((r) => (r as { id: string }).id));

  const buckets = [RAW_BUCKET, ...TEACHER_BUCKETS];
  for (const bucket of buckets) {
    const known = bucket === RAW_BUCKET ? studentIds : teacherIds;
    const { data: folders } = await admin.storage.from(bucket).list("", { limit: 1000 });
    for (const folder of folders ?? []) {
      const ownerId = folder.name;
      if (!ownerId) continue;
      if (known.has(ownerId)) continue;
      scanned += 1;
      const { data: inner } = await admin.storage.from(bucket).list(ownerId, { limit: 1000 });
      const paths: string[] = [];
      for (const item of inner ?? []) {
        if (item.id === null || item.name === ".emptyFolderPlaceholder") {
          // مجلد جوه مجلد: {student}/{assessment}/{file}
          const { data: files } = await admin.storage
            .from(bucket)
            .list(`${ownerId}/${item.name}`, { limit: 1000 });
          for (const file of files ?? []) {
            if (file.id) paths.push(`${ownerId}/${item.name}/${file.name}`);
          }
          continue;
        }
        paths.push(`${ownerId}/${item.name}`);
      }
      if (paths.length === 0) continue;
      const { error } = await admin.storage.from(bucket).remove(paths);
      if (!error) removed.push(...paths.map((path) => `${bucket}/${path}`));
    }
  }

  return { removed, scanned };
}
