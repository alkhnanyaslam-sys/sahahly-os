import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { PUBLISHABLE_STATUSES } from "@/lib/owner-question-shared";
import {
  bankTable,
  guardOwnerApi,
  loadSourceBooks,
  rowPublishBlockers,
  sourcePublishable,
  type BankRowLite,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IDS = 100;

/**
 * إجراءات جماعية على أسئلة محددة: حجز (held + سبب) أو إلغاء حجز.
 * لا حذف نهائيًا. إلغاء الحجز فقط لصف محجوز مكتمل من مصدر موثّق مسموح،
 * وبحالة نشر يختارها المالك صراحة — المصدر التجاري غير الموثّق لا يُفتح هنا.
 */
export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, { write: true, scope: "content.review" });
  if (denied) return denied;

  let body: { ids?: unknown; action?: unknown; reason?: unknown; targetStatus?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }

  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];
  if (ids.length === 0) return ownerJson({ error: "حدّد سؤالًا واحدًا على الأقل." }, 400);
  if (ids.length > MAX_IDS)
    return ownerJson({ error: `الإجراء الجماعي بحد أقصى ${MAX_IDS} سؤال في المرة.` }, 400);

  const action = body.action === "hold" || body.action === "unhold" ? body.action : null;
  if (!action) return ownerJson({ error: "إجراء غير معروف." }, 400);

  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (action === "hold" && !reason)
    return ownerJson({ error: "الحجز يشترط سببًا مكتوبًا." }, 400);

  const targetStatus = typeof body.targetStatus === "string" ? body.targetStatus : "";
  if (
    action === "unhold" &&
    !(PUBLISHABLE_STATUSES as readonly string[]).includes(targetStatus)
  )
    return ownerJson({ error: "اختر حالة النشر بعد إلغاء الحجز صراحة." }, 400);

  const admin = createAdminClient();
  const { data, error } = await bankTable(admin)
    .select(
      "id, subject, topic, format, question, options, correct_index, explanation, model_answer, source_book, answer_status, needs_figure, figures, row_state"
    )
    .in("id", ids)
    .abortSignal(ownerTimeout(10000));
  if (error || !data)
    return ownerJson({ error: "تعذّرت قراءة الأسئلة المحددة. جرّب تاني." }, 500);

  const rows = data as BankRowLite[];
  const skipped: { id: string; reason: string }[] = [];
  const eligible: string[] = [];

  if (action === "hold") {
    for (const row of rows) {
      if (row.answer_status === "held") skipped.push({ id: row.id, reason: "محجوز أصلًا" });
      else eligible.push(row.id);
    }
  } else {
    const { rows: sourceBooks, error: sourceError } = await loadSourceBooks(admin);
    if (sourceError) return ownerJson({ error: sourceError }, 500);
    for (const row of rows) {
      if (row.answer_status !== "held") {
        skipped.push({ id: row.id, reason: "مش محجوز، فلا إلغاء حجز له" });
        continue;
      }
      const source = sourcePublishable(row.source_book, sourceBooks);
      if (!source.ok) {
        skipped.push({ id: row.id, reason: source.reason ?? "المصدر غير مسموح بالنشر" });
        continue;
      }
      const blockers = rowPublishBlockers(row);
      if (blockers.length > 0) {
        skipped.push({ id: row.id, reason: blockers.join("؛ ") });
        continue;
      }
      eligible.push(row.id);
    }
  }

  const missing = ids.filter((id) => !rows.some((row) => row.id === id));
  for (const id of missing) skipped.push({ id, reason: "غير موجود" });

  let affected = 0;
  if (eligible.length > 0) {
    const patch =
      action === "hold"
        ? { answer_status: "held", hold_reason: reason, updated_at: new Date().toISOString() }
        : { answer_status: targetStatus, hold_reason: null, updated_at: new Date().toISOString() };
    const { data: updated, error: updateError } = await bankTable(admin)
      .update(patch)
      .in("id", eligible)
      .select("id")
      .abortSignal(ownerTimeout(10000));
    if (updateError)
      return ownerJson({ error: "تعذّر تنفيذ الإجراء. لم يتغيّر شيء، جرّب تاني." }, 500);
    affected = Array.isArray(updated) ? updated.length : eligible.length;
  }

  await auditOwnerAction({
    action: action === "hold" ? "question.bulk_hold" : "question.bulk_unhold",
    entityType: "question_bank",
    details: {
      requested: ids.length,
      affected,
      skipped: skipped.length,
      reason: action === "hold" ? reason : undefined,
      targetStatus: action === "unhold" ? targetStatus : undefined,
      ids: eligible.slice(0, MAX_IDS),
    },
  });

  return ownerJson({ ok: true, affected, skipped });
}
