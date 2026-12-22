import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { validateQuestionInput } from "@/lib/owner-question-shared";
import {
  bankTable,
  guardOwnerApi,
  parseQuestionInput,
  publishGateError,
  questionHash,
  questionRowFromInput,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * تعديل سؤال قائم. لا حذف. النشر (حالة قابلة للخدمة) لمصدر موثّق فقط،
 * والحجز بسبب مكتوب. تغيير نص السؤال يحدّث البصمة ويرفض التكرار.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await guardOwnerApi(request, { write: true, scope: "content.manage" });
  if (denied) return denied;
  const { id } = await params;
  if (!id) return ownerJson({ error: "السؤال غير معروف." }, 400);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }

  const input = parseQuestionInput(body);

  const admin = createAdminClient();
  const { data: current, error: readError } = await bankTable(admin)
    .select("id, answer_status, source_book, question_hash, parts")
    .eq("id", id)
    .maybeSingle()
    .abortSignal(ownerTimeout());
  if (readError) return ownerJson({ error: "تعذّرت قراءة السؤال. جرّب تاني." }, 500);
  if (!current) return ownerJson({ error: "السؤال غير موجود." }, 404);

  // سؤال بأجزاء يحمل إجابته في أجزائه؛ لا نطلب إجابة نموذجية واحدة منه.
  const hasParts = Array.isArray(current.parts) && current.parts.length > 0;
  const errors = validateQuestionInput(input).filter(
    (error) => !(hasParts && error.includes("إجابة نموذجية"))
  );
  if (errors.length > 0) return ownerJson({ error: errors[0], errors }, 400);

  const gateError = await publishGateError(admin, input);
  if (gateError) return ownerJson({ error: gateError }, 400);

  const hash = questionHash(input.question);
  if (hash !== current.question_hash) {
    const { data: duplicate } = await bankTable(admin)
      .select("id")
      .eq("question_hash", hash)
      .neq("id", id)
      .limit(1)
      .abortSignal(ownerTimeout());
    if (Array.isArray(duplicate) && duplicate.length > 0)
      return ownerJson(
        { error: "فيه سؤال آخر بنفس النص في البنك.", duplicateId: duplicate[0].id },
        409
      );
  }

  const { error } = await bankTable(admin)
    .update(questionRowFromInput(input))
    .eq("id", id)
    .abortSignal(ownerTimeout(10000));
  if (error) return ownerJson({ error: "تعذّر حفظ التعديل. جرّب تاني." }, 500);

  await auditOwnerAction({
    action: "question.update",
    entityType: "question_bank",
    entityId: id,
    details: {
      subject: input.subject,
      fromStatus: current.answer_status,
      toStatus: input.answerStatus,
      fromSourceBook: current.source_book,
      toSourceBook: input.sourceBook || null,
      textChanged: hash !== current.question_hash,
    },
  });
  return ownerJson({ ok: true, id });
}
