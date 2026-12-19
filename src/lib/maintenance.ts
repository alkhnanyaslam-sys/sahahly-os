import { createAdminClient } from "@/lib/supabase/server";

/**
 * صيانة دورية: بتتنادى من طابور المراجعة ومن المهمة اليومية.
 *
 * 1) ورقة اتصححت آليًا وماخلصتش (pending_ai) بتتحوّل مراجعة يدوية برسالة
 *    المدرس يفهمها، بدل ما تفضل معلّقة في النص من غير درجة ومن غير سبب.
 * 2) ملفات اترفعت ومحدش عمل بيها تسليم (رفع اتقطع في النص) بتتمسح بعد يوم.
 */

const RAW_BUCKET = "raw-submissions";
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
