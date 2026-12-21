import { after } from "next/server";
import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import { signatureMatches, sha256 } from "@/lib/contest/upload";
import { enqueueJobs } from "@/lib/contest/jobs";
import { uploadCompleteSchema } from "@/lib/contest/schemas";
import { firstZodError } from "@/lib/validation";
import type { UploadRow } from "@/lib/contest/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const BUCKET = "contest-files";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * إغلاق الرفع: السيرفر بيقرا الجسم المخزَّن، بيتحقق منه، بيحسب البصمة بنفسه،
 * وبيقرر لو مكرر. البصمة اللي جاية من المتصفح ما بتتستخدمش كحكم.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let context;
  try {
    context = await requireApiParticipant();
  } catch (error) {
    const response = contestAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const { participant } = context;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = uploadCompleteSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error, "الطلب مش مظبوط.") }, { status: 400 });
  }

  const db = contestDb();
  const { data: upload } = await db
    .from<UploadRow>("contest_uploads")
    .select("*")
    .eq("id", parsed.data.upload_id)
    .eq("participant_id", participant.id)
    .maybeSingle();

  if (!upload) {
    return Response.json({ error: "الملف مش موجود." }, { status: 404 });
  }

  // إعادة نداء لنفس الملف: بنرجّع الحالة الحالية بدل ما نعمل شغل تاني.
  if (upload.processing_status !== "uploaded") {
    return Response.json({
      upload_id: upload.id,
      status: upload.processing_status,
      review_status: upload.review_status,
      duplicate: upload.review_status === "duplicate",
    });
  }

  const { data: blob, error: downloadError } = await db.storage
    .from(BUCKET)
    .download(upload.storage_path);

  if (downloadError || !blob) {
    await db
      .from("contest_uploads")
      .update({
        processing_status: "failed",
        rejection_reason: "الملف ما وصلش للتخزين.",
      })
      .eq("id", upload.id);
    return Response.json({ error: "الملف ما وصلش. جرّب ترفعه تاني." }, { status: 409 });
  }

  const buffer = Buffer.from(await blob.arrayBuffer());

  // الحجم: لو الجسم أكبر من اللي أُعلن، الرفع مش مطابق للتجهيز.
  if (buffer.byteLength === 0 || buffer.byteLength > upload.file_size * 1.05 + 1024) {
    await db
      .from("contest_uploads")
      .update({
        processing_status: "failed",
        rejection_reason: "حجم الملف ما يطابقش اللي اتسجل.",
      })
      .eq("id", upload.id);
    return Response.json({ error: "حجم الملف ما يطابقش. ارفعه تاني." }, { status: 400 });
  }

  if (!signatureMatches(buffer, upload.mime_type)) {
    await db
      .from("contest_uploads")
      .update({
        processing_status: "failed",
        review_status: "rejected",
        rejection_reason: "الملف مش بالصيغة اللي بيقول عليها.",
      })
      .eq("id", upload.id);
    return Response.json({ error: "الملف تالف أو مش بالصيغة المعلنة." }, { status: 415 });
  }

  const hash = sha256(buffer);

  // كشف التكرار الأول: نفس البايتات في نفس المسابقة عند أي مشارك.
  const { data: twin } = await db
    .from<Pick<UploadRow, "id">>("contest_uploads")
    .select("id")
    .eq("contest_id", upload.contest_id)
    .eq("sha256_hash", hash)
    .neq("id", upload.id)
    .limit(1)
    .maybeSingle();

  if (twin) {
    await db
      .from("contest_uploads")
      .update({
        sha256_hash: hash,
        processing_status: "processed",
        review_status: "duplicate",
        duplicate_of: twin.id,
        rejection_reason: "الملف موجود بالفعل في المسابقة بنفس المحتوى.",
      })
      .eq("id", upload.id);

    return Response.json({
      upload_id: upload.id,
      status: "processed",
      review_status: "duplicate",
      duplicate: true,
      message: "الملف ده مكرر. النقاط بتتحسب للملف الأصلي.",
    });
  }

  const { error: updateError } = await db
    .from("contest_uploads")
    .update({ sha256_hash: hash, processing_status: "validating" })
    .eq("id", upload.id);

  if (updateError) {
    console.error("[contest] upload complete failed:", updateError.message);
    return Response.json({ error: "مقدرناش نسجل الملف. جرّب تاني." }, { status: 500 });
  }

  await enqueueJobs(upload.id, ["fingerprint", "extract", "classify", "quality"]);

  // العامل بيشتغل بعد الرد: الطالب بياخد جوابه فورًا، والمعالجة بتكمل لوحدها.
  after(async () => {
    try {
      await fetch(new URL("/api/contest/process", request.url), {
        method: "POST",
        headers: { "x-internal-secret": process.env.INTERNAL_API_SECRET ?? "" },
      });
    } catch (error) {
      console.error("[contest] worker kick failed:", error);
    }
  });

  return Response.json({
    upload_id: upload.id,
    status: "validating",
    review_status: "pending",
    duplicate: false,
    message: "الملف وصل. بنفحصه دلوقتي.",
  });
}
