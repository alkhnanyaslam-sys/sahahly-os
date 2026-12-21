import { z } from "zod";
import { contestDb } from "@/lib/contest/db";
import { getContestStaff, staffHas } from "@/lib/contest/auth";
import { enqueueJobs } from "@/lib/contest/jobs";
import { planAwards, rulesToMap } from "@/lib/contest/points";
import type { PointRuleRow, UploadRow } from "@/lib/contest/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const decisionSchema = z.object({
  upload_id: z.string().uuid(),
  decision: z.enum(["approve", "reject", "needs_more_review"]),
  notes: z.string().trim().max(2000).optional(),
  rejection_reason: z.string().trim().max(500).optional(),
});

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
 * قرار المراجعة على ملف: اعتماد، رفض، أو طلب مراجعة إضافية.
 *
 * الاعتماد هو اللحظة الوحيدة اللي بتتحول فيها ملفات إلى نقاط:
 * 1) حالة الملف بتبقى approved.
 * 2) قيود النقاط بتتكتب من contest_award_points في القاعدة (سقوف + منع تكرار).
 * 3) مهام الملخص والأسئلة بتتسجل، والملف ما بيتولّدش منه حاجة قبل الاعتماد.
 *
 * لو النقاط فشلت بعد ما الحالة اتغيرت، بنرجّع 500 صريح: ملف معتمد بنقاط جزئية
 * أسوأ من فشل واضح، لأن حد هيعتمد على رقم غلط.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  const staff = await getContestStaff();
  if (!staffHas(staff, "reviewer")) {
    return Response.json({ error: "مالكش صلاحية مراجعة المحتوى." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "الطلب ناقص أو مش مظبوط." }, { status: 400 });
  }

  const db = contestDb();
  const { data: upload } = await db
    .from<UploadRow>("contest_uploads")
    .select("*")
    .eq("id", parsed.data.upload_id)
    .maybeSingle();

  if (!upload) {
    return Response.json({ error: "الملف مش موجود." }, { status: 404 });
  }
  if (upload.review_status === "duplicate") {
    return Response.json({ error: "الملف مكرر، ومينفعش يتعتمد." }, { status: 409 });
  }

  const decision = parsed.data.decision;
  if (decision === "reject" && !parsed.data.rejection_reason) {
    return Response.json({ error: "سبب الرفض مطلوب." }, { status: 400 });
  }

  const nextStatus =
    decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "needs_review";

  const { error: updateError } = await db
    .from("contest_uploads")
    .update({
      review_status: nextStatus,
      rejection_reason: decision === "reject" ? parsed.data.rejection_reason : null,
    })
    .eq("id", upload.id);

  if (updateError) {
    console.error("[contest] review update failed:", updateError.message);
    return Response.json({ error: "مقدرناش نحفظ القرار." }, { status: 500 });
  }

  await db.from("content_review").insert({
    upload_id: upload.id,
    reviewer_id: staff?.userId ?? null,
    review_status:
      decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "needs_more_review",
    review_notes: parsed.data.notes ?? parsed.data.rejection_reason ?? null,
    previous_classification: upload.classification,
  });

  await db.from("admin_audit_log").insert({
    actor_id: staff?.userId ?? null,
    action: `contest.upload.${decision}`,
    entity_type: "contest_upload",
    entity_id: upload.id,
    before_data: { review_status: upload.review_status },
    after_data: { review_status: nextStatus },
    outcome: "success",
    details: { notes: parsed.data.notes ?? "", rejection_reason: parsed.data.rejection_reason ?? "" },
  });

  if (decision !== "approve") {
    return Response.json({ ok: true, upload_id: upload.id, review_status: nextStatus, points: 0 });
  }

  // النقاط: من أوزان القاعدة، ومن درجات التقييم المخزّنة على الملف.
  const quality = (upload.classification?.quality ?? {}) as {
    quality_score?: number;
    clarity?: number;
    completeness?: number;
  };
  const classification = (upload.classification ?? {}) as { confidence?: number };

  const { data: ruleRows } = await db
    .from<PointRuleRow>("contest_point_rules")
    .select("*")
    .eq("contest_id", upload.contest_id);
  const rules = rulesToMap(ruleRows ?? []);

  const lines = planAwards(
    {
      quality: quality.quality_score ?? upload.quality_score ?? 0,
      clarity: quality.clarity ?? 0,
      completeness: quality.completeness ?? 0,
      confidence: classification.confidence ?? 0,
      subject: upload.detected_subject,
    },
    rules
  );

  let awarded = 0;
  for (const line of lines) {
    const { data, error } = await db.rpc<number>("contest_award_points", {
      p_upload_id: upload.id,
      p_event_type: line.event_type,
      p_points: line.points,
      p_reason: line.reason,
      p_actor: staff?.userId ?? null,
    });
    if (error) {
      console.error("[contest] award failed:", error.message);
      return Response.json(
        { error: "الملف اتعتمد، والنقاط ما اتحسبتش. بلّغ فريق المنصة قبل ما تعتمد ملف تاني." },
        { status: 500 }
      );
    }
    awarded += typeof data === "number" ? data : 0;
  }

  await enqueueJobs(upload.id, ["summary", "quiz"]);

  return Response.json({
    ok: true,
    upload_id: upload.id,
    review_status: "approved",
    points: awarded,
    next_jobs: ["summary", "quiz"],
  });
}
