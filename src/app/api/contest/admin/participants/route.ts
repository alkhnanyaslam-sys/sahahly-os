import { contestDb } from "@/lib/contest/db";
import { getContestStaff, staffHas } from "@/lib/contest/auth";
import { checkDecision, decisionPatch, isVerified, verifiedChannels } from "@/lib/contest/approval";
import { participantDecisionSchema } from "@/lib/contest/schemas";
import type { ContestRow, ParticipantRow } from "@/lib/contest/types";
import { allowRequest } from "@/lib/rate-limit";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 30;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

const REVIEW_ROLES = new Set(["contest_admin", "participant_manager"]);

async function requireReviewer() {
  const staff = await getContestStaff();
  const allowed = staff && (staff.isPlatformAdmin || staff.roles.some((role) => REVIEW_ROLES.has(role)));
  return allowed ? staff : null;
}

async function activeContest(): Promise<ContestRow | null> {
  const db = contestDb();
  const { data } = await db
    .from<ContestRow>("contests")
    .select("*")
    .eq("status", "active")
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

/**
 * طابور مراجعة المشاركين.
 *
 * GET: المشاركون اللي مستنيين قرار (الافتراضي `registered`)، بالأقدم الأول،
 *      ومعاهم القنوات اللي اتأكدت فعلًا — عشان المراجع يعرف هو بيبص على إيه.
 * POST: قرار واحد: موافقة أو رفض، بسبب اختياري.
 *
 * الموافقة محتاجة تحقق سابق (بريد أو واتساب). مفيش «موافقة على مجهول»:
 * التحقق ملكية، والموافقة قرار — والاتنين مطلوبين.
 *
 * كل قرار بيتسجل في `admin_audit_log` لو صاحبه منصة أدمن، وفي صف المشارك
 * نفسه في كل الحالات (approved_by + approved_at + decision_note).
 */
export async function GET(request: Request) {
  const staff = await requireReviewer();
  if (!staff) {
    return Response.json({ error: "مش مسموح." }, { status: 403 });
  }

  const url = new URL(request.url);
  const statusParam = (url.searchParams.get("status") ?? "registered").trim();
  const allowedStatuses = ["registered", "active", "disqualified", "withdrawn"];
  if (!allowedStatuses.includes(statusParam)) {
    return Response.json({ error: "حالة مش معروفة." }, { status: 400 });
  }
  const limitRaw = Number(url.searchParams.get("limit") ?? 100);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200) : 100;

  const contest = await activeContest();
  if (!contest) {
    return Response.json({ error: "مفيش مسابقة مفتوحة دلوقتي." }, { status: 409 });
  }

  const db = contestDb();
  const { data: rows, error } = await db
    .from<ParticipantRow>("contest_participants")
    .select("*")
    .eq("contest_id", contest.id)
    .eq("participant_status", statusParam)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("[contest] admin participants list failed:", error.message);
    return Response.json({ error: "مقدرناش نقرا الطابور." }, { status: 500 });
  }

  const participants = (rows ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    display_name: row.display_name,
    whatsapp_number: row.whatsapp_number,
    governorate: row.governorate,
    academic_track: row.academic_track,
    educational_system: row.educational_system,
    participant_status: row.participant_status,
    verified: isVerified(row),
    verified_channels: verifiedChannels(row),
    created_at: row.created_at,
    approved_at: row.approved_at,
    decision_note: row.decision_note,
  }));

  return Response.json({
    contest: { id: contest.id, title: contest.title, slug: contest.slug },
    status: statusParam,
    count: participants.length,
    // الجاهز للمراجعة الأول: متأكد ومستني قرار.
    ready_count: participants.filter((row) => row.verified).length,
    participants,
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  const staff = await requireReviewer();
  if (!staff) {
    return Response.json({ error: "مش مسموح." }, { status: 403 });
  }

  if (!(await allowRequest("contest-participant-decision", staff.userId, 3600, 300))) {
    return Response.json({ error: "قرارات كتير في وقت قصير. جرّب بعد شوية." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  const parsed = participantDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "القرار مش مظبوط.") },
      { status: 400 }
    );
  }
  const { participant_id: participantId, decision, note } = parsed.data;

  const contest = await activeContest();
  if (!contest) {
    return Response.json({ error: "مفيش مسابقة مفتوحة دلوقتي." }, { status: 409 });
  }

  const db = contestDb();
  const { data: participant } = await db
    .from<ParticipantRow>("contest_participants")
    .select("*")
    .eq("id", participantId)
    .eq("contest_id", contest.id)
    .maybeSingle();

  if (!participant) {
    return Response.json({ error: "مفيش مشارك بالمعرّف ده في المسابقة الحالية." }, { status: 404 });
  }

  const check = checkDecision(decision, participant);
  if (!check.ok) {
    const message =
      check.reason === "unverified"
        ? "المشارك ده لسه ما أكّدش بريده ولا واتسابه. التحقق لازم يسبق الموافقة."
        : check.reason === "already_active"
          ? "المشارك ده متفعّل بالفعل."
          : "المشارك ده مرفوض بالفعل.";
    return Response.json({ error: message, reason: check.reason }, { status: 409 });
  }

  const now = new Date().toISOString();
  const patch = decisionPatch(decision, staff.userId, note ?? null, now);

  const { error: updateError } = await db
    .from("contest_participants")
    .update(patch)
    .eq("id", participant.id);

  if (updateError) {
    console.error("[contest] admin decision failed:", updateError.message);
    return Response.json({ error: "مقدرناش نحفظ القرار. جرّب تاني." }, { status: 500 });
  }

  // السجل: قرار المسابقة في صف المشارك، وأثر إداري لو صاحبه منصة أدمن.
  // actor_id بيربط على platform_admins، فبيتسجّل بس لو الدور ده موجود.
  if (staff.isPlatformAdmin) {
    const { error: auditError } = await db.from("admin_audit_log").insert({
      actor_id: staff.userId,
      action: decision === "approve" ? "contest_participant_approve" : "contest_participant_reject",
      entity_type: "contest_participant",
      entity_id: participant.id,
      before_data: { participant_status: participant.participant_status },
      after_data: { participant_status: check.status, decision_note: note ?? null },
    });
    if (auditError) {
      // القرار اتحفظ؛ سطر السجل مش سبب نرجّع فشل ونخلي المراجع يعيد القرار.
      console.error("[contest] audit log write failed:", auditError.message);
    }
  }

  return Response.json({
    ok: true,
    participant_id: participant.id,
    participant_status: check.status,
    approved_at: patch.approved_at,
  });
}
