import { claimJobs, completeJob, failJob } from "@/lib/contest/jobs";
import { runJob } from "@/lib/contest/pipeline";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * العامل: بيسحب مهام مستحقة وينفّذها.
 *
 * محمي بسرّ داخلي في الهيدر، وبيترفض لو السر مش مضبوط — عامل مفتوح على
 * الإنترنت بيحرق رصيد الموديل في دقايق. كل مهمة بتتعلّم running قبل التنفيذ،
 * والفشل بيرجعها بتباعد متزايد لغاية max_attempts ثم dead.
 */
export async function POST(request: Request) {
  const secret = (process.env.CONTEST_WORKER_SECRET ?? process.env.INTERNAL_API_SECRET ?? "").trim();
  if (!secret) {
    return Response.json({ error: "worker secret not configured" }, { status: 503 });
  }
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (provided !== secret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const jobs = await claimJobs(3);
  const results: Array<{ job: string; stage: string; ok: boolean; detail: string }> = [];

  for (const job of jobs) {
    const result = await runJob(job);
    if (result.ok) {
      await completeJob(job.id);
    } else {
      await failJob(job, result.detail);
    }
    results.push({ job: job.id, ...result });
  }

  return Response.json({ processed: results.length, results });
}
