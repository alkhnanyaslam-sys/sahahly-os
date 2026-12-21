import { contestDb } from "@/lib/contest/db";
import { getContestStaff, staffHas } from "@/lib/contest/auth";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 30;

const actionSchema = z.object({
  participant_id: z.string().uuid(),
  action: z.enum(["approve", "disqualify", "withdraw", "reactivate"]),
  reason: z.string().trim().max(500).optional(),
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

const NEXT_STATUS: Record<string, string> = {
  approve: "active",
  disqualify: "disqualified",
  withdraw: "withdrawn",
  reactivate: "registered",
};

/**
 * قرارات المشاركة: المكان الوحيد في الكود اللي بيكتب participant_status.
 *
 * السبب إن البوابة دي موجودة: التحقق من رقم الواتساب مش موافقة على المشاركة.
 * الطالب بيتأكد رقمه، وبعدها القرار بيتاخد هنا بفاعل مسمّى وسبب مكتوب،
 * وكل قرار بيتسجل في admin_audit_log.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  const staff = await getContestStaff();
  if (!staffHas(staff, "participant_manager")) {
    return Response.json({ error: "مالكش صلاحية إدارة المشاركين." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "الطلب ناقص أو مش مظبوط." }, { status: 400 });
  }

  const nextStatus = NEXT_STATUS[parsed.data.action];
  if (!nextStatus) {
    return Response.json({ error: "إجراء غير معروف." }, { status: 400 });
  }

  const db = contestDb();
  const { data: before } = await db
    .from<Record<string, unknown>>("contest_participants")
    .select("*")
    .eq("id", parsed.data.participant_id)
    .maybeSingle();

  if (!before) {
    return Response.json({ error: "المشارك مش موجود." }, { status: 404 });
  }

  // الاعتماد اليدوي معناه إن إنسان شاف الرقم وتأكد منه. بنسجل التحقق ده
  // كتحقق يدوي، بنفس العمود اللي التحقق التلقائي بيكتب فيه، عشان الشاشات
  // ما تحتاجش تعرف مين اللي أكّد.
  const patch: Record<string, unknown> = { participant_status: nextStatus };
  if (parsed.data.action === "approve") {
    patch.whatsapp_verified_at = new Date().toISOString();
  }

  const { error: updateError } = await db
    .from("contest_participants")
    .update(patch)
    .eq("id", parsed.data.participant_id);

  if (updateError) {
    console.error("[contest] participant status update failed:", updateError.message);
    return Response.json({ error: "مقدرناش نحفظ القرار." }, { status: 500 });
  }

  const { error: auditError } = await db.from("admin_audit_log").insert({
    actor_id: staff?.userId ?? null,
    action: `contest.participant.${parsed.data.action}`,
    entity_type: "contest_participant",
    entity_id: parsed.data.participant_id,
    before_data: before,
    after_data: { participant_status: nextStatus },
    outcome: "success",
    details: {
      reason: parsed.data.reason ?? "",
      verification_method: parsed.data.action === "approve" ? "manual_admin" : null,
    },
  });

  if (auditError) {
    // القرار اتحفظ والسجل ما اتكتبش: بنقولها صريحة بدل ما نسكت.
    console.error("[contest] audit write failed:", auditError.message);
    return Response.json(
      { error: "اتحفظ القرار، وسجل التدقيق ما اتكتبش. بلّغ فريق المنصة." },
      { status: 500 }
    );
  }

  return Response.json({ ok: true, participant_id: parsed.data.participant_id, status: nextStatus });
}
