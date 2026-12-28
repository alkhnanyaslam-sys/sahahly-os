import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { contestDb } from "@/lib/contest/db";
import { claimJobs, completeJob, failJob, uploadJobsState } from "@/lib/contest/jobs";
import { classifyDocument, assessQuality } from "@/lib/contest/ai";
import { prepareForExtraction } from "@/lib/ministry-extract";
import { transcribePdfWithVision } from "@/lib/contest/vision";
import { planAwards, totalAward, rulesToMap, DEFAULT_POINT_RULES } from "@/lib/contest/points";
import type { JobRow, PointRuleRow, UploadRow } from "@/lib/contest/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "contest-files";
const BATCH = 5;

function authorized(req: Request): boolean {
  const candidates = [
    (process.env.INTERNAL_API_SECRET ?? "").trim(),
    (process.env.CRON_SECRET ?? "").trim(),
  ].filter((value) => value.length >= 16);
  if (candidates.length === 0) return false;
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const provided = (
    req.headers.get("x-internal-secret") ||
    bearer ||
    new URL(req.url).searchParams.get("secret") ||
    ""
  ).trim();
  if (!provided) return false;
  const a = Buffer.from(provided);
  return candidates.some((secret) => {
    const b = Buffer.from(secret);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

async function extractText(bytes: Uint8Array, mime: string, filename: string): Promise<string> {
  if (mime.startsWith("text/") || /\.(txt|md|csv)$/i.test(filename)) {
    return Buffer.from(bytes).toString("utf8");
  }
  if (mime === "application/pdf" || /\.pdf$/i.test(filename)) {
    const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({
      data: bytes,
      useSystemFonts: false,
      isEvalSupported: false,
      useWorkerFetch: false,
      disableFontFace: true,
    });
    const doc = await task.promise;
    const parts: string[] = [];
    const total = Math.min(doc.numPages, 60);
    for (let n = 1; n <= total; n += 1) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      parts.push(
        content.items
          .map((item: any) => (typeof item.str === "string" ? item.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
      );
      page.cleanup();
    }
    // pdfjs v4: الإنهاء على الـloading task، مش على مستند الـpromise.
    if (typeof task.destroy === "function") await task.destroy();
    else if (typeof doc.destroy === "function") await doc.destroy();
    return parts.join("\n\n");
  }
  throw new Error(`نوع ملف غير مدعوم للاستخراج: ${mime}`);
}

async function pointRules(): Promise<Record<string, number>> {
  const db = contestDb();
  const { data } = await db.from<PointRuleRow>("contest_point_rules").select("*");
  const rows = data ?? [];
  if (rows.length === 0) return DEFAULT_POINT_RULES;
  return { ...DEFAULT_POINT_RULES, ...rulesToMap(rows) };
}

async function processUpload(uploadId: string): Promise<{ points: number; lines: number }> {
  const db = contestDb();
  const { data: upload } = await db
    .from<UploadRow>("contest_uploads")
    .select("*")
    .eq("id", uploadId)
    .maybeSingle();
  if (!upload) throw new Error("الرفع مش موجود");

  await db.from("contest_uploads").update({ processing_status: "processing" }).eq("id", uploadId);

  const { data: blob, error: dlError } = await db.storage.from(BUCKET).download(upload.storage_path);
  if (dlError || !blob) throw new Error("تنزيل الملف فشل");

  const bytes = new Uint8Array(await blob.arrayBuffer());
  // pdfjs بينقل الـbuffer للـworker ويفضل detached بعد أول قراءة، فبنحتفظ بنسخة
  // سليمة للرؤية قبل أي استخراج نص.
  const pristine = bytes.slice();
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  if (upload.sha256_hash && digest !== upload.sha256_hash) {
    throw new Error("بصمة الملف مش مطابقة للمسجّل عند الرفع");
  }

  // ملف مصوّر (صورة تليفون/سكان) بيطلع نصه فاضي أو أقل من 200 حرف — وده مش
  // خطأ، ده الحالة الواقعية لورقة إجابات. بنكمّل للمراجعة/الرؤية بدل ما نرمي.
  const text = await extractText(bytes, upload.mime_type, upload.original_filename);

  // بوابة جودة النص قبل أي تقييم: النص العربي المستخرج من PDFs كتير بيطلع
  // أشكال عرض معزولة أو بترتيب بصري، والتقييم عليه بيدي صفر لطالب رفع ملف سليم.
  // القرار هنا: النص التالف يروح مراجعة بشرية، مايتقيّمش خالص.
  const prepared = prepareForExtraction(text);
  let sourceText = prepared.repaired;
  const reviewOnly = async (reason: string, extra: Record<string, unknown> = {}) => {
    await db
      .from("contest_uploads")
      .update({
        processing_status: "processed",
        review_status: "needs_review",
        classification: {
          review_reason: reason,
          extraction: { route: prepared.route, verdict: prepared.verdict, note: prepared.note },
          ...extra,
        },
      })
      .eq("id", uploadId);
    return { points: 0, lines: 0 };
  };

  if (prepared.route !== "text") {
    const isPdf = upload.mime_type === "application/pdf" || /\.pdf$/i.test(upload.original_filename);
    // نص فاضي من PDF = صفحات مصوّرة، والرؤية هي الحل. مش PDF = مراجعة.
    if (prepared.route === "skip" && !isPdf) return reviewOnly("extraction_skip");
    const visionPages = 3;
    try {
      const vision = await transcribePdfWithVision(pristine, { maxPages: visionPages, budgetMs: 50000 });
      if (vision.totalPages > visionPages) {
        return reviewOnly("document_too_long_for_vision", { vision: { total_pages: vision.totalPages, read_pages: vision.pages } });
      }
      const afterVision = prepareForExtraction(vision.text);
      if (afterVision.route !== "text") return reviewOnly("vision_text_unusable", { vision: { model: vision.model, ms: vision.ms } });
      sourceText = afterVision.repaired;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return reviewOnly("vision_unavailable", { vision_error: message.slice(0, 200) });
    }
  }

  // فشل الـAI مش فشل رفع: الطالب رفع ملفه، وده حصل. التقييم اللي ما اشتغلش
  // يروح مراجعة بشرية بسببه المكتوب، مش شاشة خطأ ومش محاولات بتخلص بالفشل.
  let classification: Awaited<ReturnType<typeof classifyDocument>>;
  let quality: Awaited<ReturnType<typeof assessQuality>>;
  try {
    classification = await classifyDocument({ text: sourceText });
    quality = await assessQuality({ text: sourceText });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .from("contest_uploads")
      .update({
        processing_status: "processed",
        review_status: "needs_review",
        classification: { ai_error: message.slice(0, 300) },
      })
      .eq("id", uploadId);
    return { points: 0, lines: 0 };
  }
  // مادة مش واضحة = مفيش قبول تلقائي: التصنيف اللي مالوش مادة مش تصنيف،
  // والنقاط بتمشي على المادة. رفض القبول هنا بيمنع اعتماد صف بلا مادة.
  const needsHuman =
    classification.needs_human_review ||
    quality.needs_human_review ||
    classification.confidence < 0.6 ||
    // تحذير من التصنيف (منه محاولة حقن تعليمات داخل الملف) = مراجعة
    // بشرية حتمًا؛ القبول التلقائي والنقاط ما يمشوش على ملف مشبوه.
    classification.warnings.length > 0 ||
    !classification.subject;

  await db
    .from("contest_uploads")
    .update({
      processing_status: "processed",
      quality_score: Math.round(quality.quality_score),
      detected_subject: classification.subject,
      detected_chapter: classification.chapter,
      detected_lesson: classification.lesson,
      classification: { ...classification, quality },
      // القيم المسموحة في القاعدة: pending / approved / rejected / needs_review / duplicate.
      // وcontest_award_points بترفض أي رفع مش approved، فالنقاط بتتحسب للمقبول بس.
      review_status: needsHuman ? "needs_review" : "approved",
    })
    .eq("id", uploadId);

  // مش مقبول = مفيش نقاط، ودالة القاعدة بترفضها أصلًا لو حاولنا.
  if (needsHuman) return { points: 0, lines: 0 };

  const rules = await pointRules();
  const lines = planAwards(
    {
      quality: quality.quality_score,
      clarity: quality.clarity,
      completeness: quality.completeness,
      confidence: classification.confidence,
      subject: classification.subject,
    },
    rules
  );
  try {
    for (const line of lines) {
      await db.rpc("contest_award_points", {
        p_upload_id: uploadId,
        p_event_type: line.event_type,
        p_points: line.points,
        p_reason: line.reason,
      });
    }
  } catch (error) {
    // الملف مقبول بس النقاط ما اتسجلتش: يروح مراجعة، والرفع يفضل ناجح.
    const message = error instanceof Error ? error.message : String(error);
    await db
      .from("contest_uploads")
      .update({
        review_status: "needs_review",
        classification: { award_error: message.slice(0, 300) },
      })
      .eq("id", uploadId);
    return { points: 0, lines: 0 };
  }
  return { points: totalAward(lines), lines: lines.length };
}

async function runJob(job: JobRow): Promise<{ points: number; lines: number }> {
  if (!["fingerprint", "extract", "classify", "quality", "validate"].includes(job.job_type)) {
    throw new Error(`نوع جوب مش متنفذ: ${job.job_type}`);
  }
  const out = await processUpload(job.upload_id);
  // سلسلة واحدة لكل ملف: أي جوب من السلسلة بيكمّل الباقي، فمفيش شغل مكرر.
  const db = contestDb();
  const { data: siblings } = await db
    .from<JobRow>("content_processing_jobs")
    .select("*")
    .eq("upload_id", job.upload_id)
    .in("job_type", ["fingerprint", "extract", "classify", "quality", "validate"])
    .in("job_status", ["queued", "running"]);
  for (const sibling of siblings ?? []) await completeJob(sibling.id);
  return out;
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const jobs = await claimJobs(BATCH);
  const results: Array<{ job: string; type: string; ok: boolean; note?: string }> = [];

  // ملف واحد بيتقيّم مرة واحدة: الطابور بيسحب ٤ جوبات لنفس الملف مع بعض،
  // وكل واحدة كانت بتعيد السلسلة كلها (رؤية + تصنيف + جودة) — أربع مرات.
  const doneUploads = new Set<string>();
  for (const job of jobs) {
    if (doneUploads.has(job.upload_id)) {
      await completeJob(job.id);
      results.push({ job: job.id, type: job.job_type, ok: true, note: "مكمّل مع ملفه" });
      continue;
    }
    try {
      const out = await runJob(job);
      doneUploads.add(job.upload_id);
      results.push({ job: job.id, type: job.job_type, ok: true, note: `نقاط ${out.points}` });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await failJob(job, message);
      results.push({ job: job.id, type: job.job_type, ok: false, note: message });
    }
  }

  // ملف خلصت جوباته كلها dead = الرفع failed بسبب مكتوب.
  const failedUploads: string[] = [];
  for (const uploadId of new Set(jobs.map((j) => j.upload_id))) {
    const state = await uploadJobsState(uploadId);
    if (state.total > 0 && state.failed === state.total) {
      const db = contestDb();
      await db
        .from("contest_uploads")
        .update({
          processing_status: "failed",
          rejection_reason: "المعالجة فشلت بعد كل المحاولات — راجع سبب فشل المهام",
        })
        .eq("id", uploadId)
        .neq("processing_status", "failed");
      failedUploads.push(uploadId);
    }
  }

  return NextResponse.json({ claimed: jobs.length, results, failedUploads });
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, batch: BATCH });
}
