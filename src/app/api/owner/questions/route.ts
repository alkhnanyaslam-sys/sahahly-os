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
import { INTERNAL_SOURCE_BOOK } from "@/lib/source-books";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** إضافة سؤال جديد: held للمراجعة افتراضيًا، والنشر باختيار صريح ومصدر موثّق. */
export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, { write: true, scope: "content.manage" });
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }

  const input = parseQuestionInput(body);
  if (!input.sourceBook.trim()) input.sourceBook = INTERNAL_SOURCE_BOOK;
  if (input.answerStatus === "held" && !input.holdReason.trim())
    input.holdReason = "سؤال جديد بانتظار المراجعة";

  const errors = validateQuestionInput(input);
  if (errors.length > 0) return ownerJson({ error: errors[0], errors }, 400);

  const admin = createAdminClient();
  const gateError = await publishGateError(admin, input);
  if (gateError) return ownerJson({ error: gateError }, 400);

  const hash = questionHash(input.question);
  const { data: existing } = await bankTable(admin)
    .select("id")
    .eq("question_hash", hash)
    .limit(1)
    .abortSignal(ownerTimeout());
  if (Array.isArray(existing) && existing.length > 0)
    return ownerJson(
      { error: "فيه سؤال بنفس النص في البنك أصلًا.", duplicateId: existing[0].id },
      409
    );

  const row = {
    ...questionRowFromInput(input),
    source: "owner_manual",
  };
  const { data, error } = await bankTable(admin)
    .insert(row)
    .select("id")
    .single()
    .abortSignal(ownerTimeout(10000));
  if (error || !data)
    return ownerJson({ error: "تعذّر حفظ السؤال. جرّب تاني." }, 500);

  await auditOwnerAction({
    action: "question.create",
    entityType: "question_bank",
    entityId: String(data.id),
    details: { subject: input.subject, answerStatus: input.answerStatus, sourceBook: input.sourceBook },
  });
  return ownerJson({ ok: true, id: data.id }, 201);
}
