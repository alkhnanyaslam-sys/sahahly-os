import crypto from "node:crypto";
import { contestDb } from "@/lib/contest/db";
import { requireApiParticipant, contestAuthErrorResponse } from "@/lib/contest/auth";
import { uploadIntentSchema } from "@/lib/contest/schemas";
import { safeFileName, uploadPath, validateIntent } from "@/lib/contest/upload";
import { cairoDateKey } from "@/lib/contest/time";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import { GATE_MESSAGES, uploadGate } from "@/lib/contest/approval";
import type { UploadRow } from "@/lib/contest/types";

export const runtime = "nodejs";
export const maxDuration = 30;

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
 * تجهيز رفع: السيرفر بيحسب المسار، بيسجّل الصف، وبيرجّع رابط رفع موقّع.
 * الملف نفسه ما بيعدّيش من الدالة، فحد 4.5 ميجابايت مش بيمسّ الرفع.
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

  const { contest, participant } = context;

  // البوابة: التحقق بيثبت الوسيلة، والموافقة بتفتح الرفع. مش active = مقفول.
  const gate = uploadGate(participant);
  if (!gate.ok) {
    const copy = GATE_MESSAGES[gate.reason];
    return Response.json(
      {
        error: `${copy.title} ${copy.body}`,
        reason: gate.reason,
        needs_verification: gate.reason === "unverified",
        needs_approval: gate.reason === "awaiting_approval",
      },
      { status: 403 }
    );
  }

  if (!(await allowRequest("contest-upload-intent", participant.id, 3600, 60))) {
    return Response.json({ error: "محاولات كتير. جرّب بعد شوية." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = uploadIntentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "بيانات الملف مش مظبوطة.") },
      { status: 400 }
    );
  }

  const validation = validateIntent({
    fileName: parsed.data.file_name,
    mimeType: parsed.data.mime_type,
    fileSize: parsed.data.file_size,
  });
  if (!validation.ok || !validation.extension || !validation.mimeType) {
    return Response.json({ error: validation.reason ?? "الملف مش مقبول." }, { status: 415 });
  }

  const db = contestDb();

  // سقف اليوم بتوقيت القاهرة.
  const today = cairoDateKey();
  const { data: recent } = await db
    .from<Pick<UploadRow, "created_at">>("contest_uploads")
    .select("created_at")
    .eq("participant_id", participant.id)
    .gte("created_at", new Date(Date.now() - 48 * 3600 * 1000).toISOString());
  const todayCount = (recent ?? []).filter(
    (row) => cairoDateKey(new Date(row.created_at)) === today
  ).length;

  if (todayCount >= contest.uploads_per_day_max) {
    return Response.json(
      {
        error: `الحد اليومي ${contest.uploads_per_day_max} ملفات. جرّب بكرة.`,
        uploads_today: todayCount,
      },
      { status: 429 }
    );
  }

  const uploadId = crypto.randomUUID();
  const path = uploadPath({
    contestId: contest.id,
    participantId: participant.id,
    uploadId,
    extension: validation.extension,
  });

  const { error: insertError } = await db.from("contest_uploads").insert({
    id: uploadId,
    contest_id: contest.id,
    participant_id: participant.id,
    original_filename: safeFileName(parsed.data.file_name),
    storage_path: path,
    mime_type: validation.mimeType,
    file_size: parsed.data.file_size,
    processing_status: "uploaded",
    review_status: "pending",
  });

  if (insertError) {
    console.error("[contest] upload intent failed:", insertError.message);
    return Response.json({ error: "مقدرناش نجهّز الرفع. جرّب تاني." }, { status: 500 });
  }

  const { data: signed, error: signError } = await db.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);

  if (signError || !signed) {
    await db.from("contest_uploads").delete().eq("id", uploadId);
    console.error("[contest] signed url failed:", signError?.message ?? "none");
    return Response.json({ error: "مقدرناش نجهّز رابط الرفع. جرّب تاني." }, { status: 500 });
  }

  return Response.json({
    upload_id: uploadId,
    path,
    token: signed.token,
    signed_url: signed.signedUrl,
    bucket: BUCKET,
    uploads_today: todayCount + 1,
    uploads_per_day_max: contest.uploads_per_day_max,
  });
}
