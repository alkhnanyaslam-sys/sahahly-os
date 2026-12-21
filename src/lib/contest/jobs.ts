import { contestDb } from "./db";
import type { JobRow, JobType } from "./types";

/**
 * طابور المعالجة الخلفية على قاعدة البيانات.
 *
 * الاختيار: pg_cron + pg_net موجودين فعلًا في قاعدة الإنتاج، فمفيش خدمة تانية
 * ولا Redis. مهمة = صف. الطلب بيسجّل الصفوف ويرد فورًا، وtick كل دقيقة بينادي
 * مسار العامل بسرّ داخلي، والعامل بيسحب اللي وقته جه.
 *
 * التكرار ممنوع بحاجتين: قيد فريد على (upload_id, job_type) عند التسجيل،
 * وcontest_award_points بترفض تمنح نفس القيد مرتين.
 */

export const JOB_TYPES: JobType[] = [
  "validate",
  "fingerprint",
  "extract",
  "classify",
  "quality",
  "summary",
  "quiz",
];

const BACKOFF_BASE_SECONDS = 60;

export async function enqueueJobs(uploadId: string, types: JobType[]): Promise<number> {
  if (types.length === 0) return 0;
  const db = contestDb();
  const rows = types.map((job_type) => ({ upload_id: uploadId, job_type }));
  const { error } = await db
    .from("content_processing_jobs")
    .upsert(rows, { onConflict: "upload_id,job_type", ignoreDuplicates: true });
  return error ? 0 : rows.length;
}

/** يسحب مهام جاهزة، ويعلّمها running في نفس الحركة. */
export async function claimJobs(limit = 3): Promise<JobRow[]> {
  const db = contestDb();
  const now = new Date().toISOString();
  const { data: due } = await db
    .from<JobRow>("content_processing_jobs")
    .select("*")
    .eq("job_status", "queued")
    .lte("run_after", now)
    .order("run_after", { ascending: true })
    .limit(limit);

  const candidates = (due ?? []).filter(Boolean);
  if (candidates.length === 0) return [];

  const claimed: JobRow[] = [];
  for (const job of candidates) {
    const { data } = await db
      .from<JobRow>("content_processing_jobs")
      .update({
        job_status: "running",
        started_at: new Date().toISOString(),
        attempts: job.attempts + 1,
      })
      .eq("id", job.id)
      .eq("job_status", "queued")
      .select("*")
      .maybeSingle();
    if (data) claimed.push(data);
  }
  return claimed;
}

export async function completeJob(jobId: string): Promise<void> {
  const db = contestDb();
  await db
    .from("content_processing_jobs")
    .update({
      job_status: "done",
      completed_at: new Date().toISOString(),
      error_message: null,
    })
    .eq("id", jobId);
}

/**
 * فشل: محاولة تانية بتباعد متزايد، وبعد max_attempts بتتحول dead.
 * الخطأ بيتخزن مختصرًا: سطر واحد يفهمه اللي بيصلّح.
 */
export async function failJob(job: JobRow, message: string): Promise<void> {
  const db = contestDb();
  const attempts = job.attempts;
  const isDead = attempts >= job.max_attempts;
  const delaySeconds = BACKOFF_BASE_SECONDS * Math.pow(2, Math.max(0, attempts - 1));
  const runAfter = new Date(Date.now() + delaySeconds * 1000).toISOString();

  await db
    .from("content_processing_jobs")
    .update({
      job_status: isDead ? "dead" : "queued",
      error_message: message.slice(0, 500),
      run_after: runAfter,
      completed_at: isDead ? new Date().toISOString() : null,
    })
    .eq("id", job.id);
}

/** هل خلصت كل مهام الملف؟ بتُستخدم لتحديث حالة المعالجة. */
export async function uploadJobsState(uploadId: string): Promise<{
  total: number;
  done: number;
  failed: number;
}> {
  const db = contestDb();
  const { data } = await db
    .from<JobRow>("content_processing_jobs")
    .select("job_status")
    .eq("upload_id", uploadId);
  const rows = data ?? [];
  return {
    total: rows.length,
    done: rows.filter((r) => r.job_status === "done").length,
    failed: rows.filter((r) => r.job_status === "dead").length,
  };
}
