import { z } from "zod";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApiActor, likePattern } from "@/lib/owner-ops";
import {
  buildOwnerQuizRows,
  isMissingOwnerSchemaError,
  publishBlockers,
} from "@/lib/owner-quiz-core";
import { createAdminClient } from "@/lib/supabase/server";
import { buildExplanation } from "@/lib/explanation-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * اختبارات المالك — خلف guardOwnerApiActor بنطاق الدور (quizzes.view/
 * quizzes.manage + نفس الأصل)، وإجراءات *_owner للمالك بس، وكل إجراء
 * يُدقَّق في admin_audit_log بالفاعل.
 *
 * - GET ?view=bank         : بحث خفيف في بنك الأسئلة لمنشئ الاختبار.
 * - GET ?view=owner_quizzes: اختبارات المالك المحفوظة (مسودة/منشور/مؤرشف).
 * - GET ?view=owner_quiz&id: معاينة اختبار مالك بأسئلته.
 * - POST create_owner      : حفظ مسودة باسم المالك (assessments.owner_id،
 *                            teacher_id/group_id فارغان فلا تظهر لمدرس/طالب).
 * - POST publish_owner     : نشر داخلي، بشرط كل الأسئلة قابلة للخدمة أصلًا.
 * - POST archive_owner / restore_owner : حذف منطقي (archived_at) واسترجاعه.
 * - POST copy              : نسخ تقييم موجود (مدرس أو مالك) بأسئلته.
 * - POST export_builder    : تصدير أسئلة مختارة CSV/JSON.
 */

const BANK_COLUMNS =
  "id, subject, topic, level, format, question, options, correct_index, model_answer, explanation, answer_status, source_book, has_figure, needs_figure";

/** شرح مضمون لصف بنك: كافٍ ومطابق زي ما هو، وإلا بديل آمن غير فارغ. */
function bankExplanation(row: Record<string, unknown>): string {
  return buildExplanation({
    explanation: (row.explanation as string | null) ?? null,
    modelAnswer: (row.model_answer as string | null) ?? null,
    options: Array.isArray(row.options) ? row.options.map((option) => String(option ?? "")) : [],
    correctIndex: typeof row.correct_index === "number" ? row.correct_index : null,
    topic: (row.topic as string | null) ?? null,
    subject: (row.subject as string | null) ?? null,
    format: (row.format as string | null) ?? null,
  }).text;
}
const OWNER_QUIZ_COLUMNS =
  "id, title, type, total_marks, deadline, answer_mode, owner_status, published_at, archived_at, created_at";

function migrationPending() {
  return ownerJson(
    {
      error:
        "حفظ اختبار باسم المالك محتاج migration 050 تتطبق على قاعدة البيانات الأول. التصدير والنسخ شغالين عادي.",
      code: "owner_schema_pending",
    },
    503
  );
}

export async function GET(request: Request) {
  const { denied, actorId, role } = await guardOwnerApiActor(request, "quizzes.view");
  if (denied || !actorId) return denied ?? ownerJson({ error: "غير مصرح." }, 403);

  const params = new URL(request.url).searchParams;
  const view = params.get("view");
  const admin = createAdminClient();

  if ((view === "owner_quizzes" || view === "owner_quiz") && role !== "owner") {
    return ownerJson({ error: "اختبارات المالك للمالك بس." }, 403);
  }

  if (view === "owner_quizzes") {
    const { data, error } = await anyTable(admin, "assessments")
      .select(OWNER_QUIZ_COLUMNS)
      .eq("owner_id", actorId)
      .order("created_at", { ascending: false })
      .limit(100)
      .abortSignal(ownerTimeout(8000));
    if (error) {
      if (isMissingOwnerSchemaError(error.message)) return migrationPending();
      return ownerJson({ error: "مقدرناش نقرا اختبارات المالك دلوقتي." }, 500);
    }
    const quizzes = (data ?? []) as Record<string, unknown>[];
    const counts = new Map<string, number>();
    if (quizzes.length > 0) {
      const { data: questionRows } = await anyTable(admin, "assessment_questions")
        .select("assessment_id")
        .in(
          "assessment_id",
          quizzes.map((quiz) => String(quiz.id))
        )
        .limit(5000)
        .abortSignal(ownerTimeout(8000));
      for (const row of (questionRows ?? []) as Record<string, unknown>[]) {
        const key = String(row.assessment_id);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return ownerJson({
      ok: true,
      quizzes: quizzes.map((quiz) => ({ ...quiz, question_count: counts.get(String(quiz.id)) ?? 0 })),
    });
  }

  if (view === "owner_quiz") {
    const id = cleanParam(params.get("id") ?? undefined, 64);
    if (!z.string().uuid().safeParse(id).success) {
      return ownerJson({ error: "معرّف الاختبار مش مظبوط." }, 400);
    }
    const { data: quiz, error } = await anyTable(admin, "assessments")
      .select(OWNER_QUIZ_COLUMNS)
      .eq("id", id)
      .eq("owner_id", actorId)
      .abortSignal(ownerTimeout(8000))
      .maybeSingle();
    if (error) {
      if (isMissingOwnerSchemaError(error.message)) return migrationPending();
      return ownerJson({ error: "مقدرناش نقرا الاختبار دلوقتي." }, 500);
    }
    if (!quiz) return ownerJson({ error: "الاختبار مش موجود." }, 404);
    let { data: questions, error: questionsError } = await anyTable(admin, "assessment_questions")
      .select("id, position, prompt, options, correct_index, points, question_type, model_answer, explanation, bank_question_id")
      .eq("assessment_id", id)
      .order("position", { ascending: true })
      .limit(500)
      .abortSignal(ownerTimeout(8000));
    if (questionsError && /explanation|question_type/.test(questionsError.message ?? "")) {
      // قبل هجرة 086: نفس المعاينة من غير عمود الشرح المحفوظ.
      ({ data: questions, error: questionsError } = await anyTable(admin, "assessment_questions")
        .select("id, position, prompt, options, correct_index, points, model_answer, bank_question_id")
        .eq("assessment_id", id)
        .order("position", { ascending: true })
        .limit(500)
        .abortSignal(ownerTimeout(8000)));
    }
    if (questionsError) {
      if (isMissingOwnerSchemaError(questionsError.message)) return migrationPending();
      return ownerJson({ error: "مقدرناش نقرا أسئلة الاختبار دلوقتي." }, 500);
    }
    // المعاينة بتجلب شرح البنك الحي بالرابط، والمحفوظ على السؤال
    // بيكسب لو موجود — والناتج دايمًا شرح مضمون غير فارغ.
    const questionRows = (questions ?? []) as Record<string, unknown>[];
    const bankIds = [
      ...new Set(
        questionRows
          .map((row) => row.bank_question_id)
          .filter((value): value is string => typeof value === "string" && value.length > 0)
      ),
    ];
    const bankById = new Map<string, Record<string, unknown>>();
    if (bankIds.length > 0) {
      const { data: bankRows } = await anyTable(admin, "question_bank")
        .select("id, subject, topic, format, options, correct_index, model_answer, explanation")
        .in("id", bankIds)
        .abortSignal(ownerTimeout(8000));
      for (const row of (bankRows ?? []) as Record<string, unknown>[]) {
        bankById.set(String(row.id), row);
      }
    }
    return ownerJson({
      ok: true,
      quiz,
      questions: questionRows.map((row) => {
        const bank = row.bank_question_id ? bankById.get(String(row.bank_question_id)) : undefined;
        const options = Array.isArray(row.options)
          ? row.options.map((option) => String(option ?? ""))
          : [];
        return {
          ...row,
          explanation: buildExplanation({
            explanation:
              typeof row.explanation === "string" && row.explanation.trim()
                ? row.explanation
                : ((bank?.explanation as string | null) ?? null),
            modelAnswer:
              (row.model_answer as string | null) ?? ((bank?.model_answer as string | null) ?? null),
            options,
            correctIndex: typeof row.correct_index === "number" ? row.correct_index : null,
            topic: (bank?.topic as string | null) ?? null,
            subject: (bank?.subject as string | null) ?? null,
            format: (row.question_type as string | null) ?? ((bank?.format as string | null) ?? null),
          }).text,
        };
      }),
    });
  }

  if (view !== "bank") return ownerJson({ error: "طلب غير معروف." }, 400);

  const q = cleanParam(params.get("q") ?? undefined, 200);
  const subject = cleanParam(params.get("subject") ?? undefined);
  const topic = cleanParam(params.get("topic") ?? undefined);
  const level = cleanParam(params.get("level") ?? undefined, 40);
  const format = cleanParam(params.get("format") ?? undefined, 40);

  let query = anyTable(admin, "question_bank").select(BANK_COLUMNS);
  if (q) query = query.ilike("question", likePattern(q));
  if (subject) query = query.ilike("subject", likePattern(subject));
  if (topic) query = query.ilike("topic", likePattern(topic));
  if (level) query = query.eq("level", level);
  if (format) query = query.eq("format", format);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(30)
    .abortSignal(ownerTimeout(8000));
  if (error) return ownerJson({ error: "مقدرناش نقرا بنك الأسئلة دلوقتي." }, 500);
  return ownerJson({
    ok: true,
    questions: ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      ...row,
      explanation: bankExplanation(row),
    })),
  });
}

const copySchema = z.object({ action: z.literal("copy"), id: z.string().uuid() });
const exportSchema = z.object({
  action: z.literal("export_builder"),
  ids: z.array(z.string().uuid()).min(1).max(200),
  format: z.enum(["csv", "json"]),
  title: z.string().trim().max(160).optional(),
});
const createOwnerSchema = z.object({
  action: z.literal("create_owner"),
  title: z.string().trim().min(2).max(160),
  type: z.enum(["homework", "quiz", "mock_exam"]).default("quiz"),
  ids: z.array(z.string().uuid()).min(1).max(200),
  pointsPerQuestion: z.number().positive().max(100).default(1),
  deadline: z.string().datetime().nullable().optional(),
});
const ownerIdSchema = z.object({
  action: z.enum(["publish_owner", "archive_owner", "restore_owner"]),
  id: z.string().uuid(),
});

export async function POST(request: Request) {
  const { denied, actorId, role } = await guardOwnerApiActor(request, "quizzes.manage");
  if (denied || !actorId) return denied ?? ownerJson({ error: "غير مصرح." }, 403);

  const body = (await request.json().catch(() => null)) as { action?: string } | null;
  if (!body?.action) return ownerJson({ error: "الطلب مش مظبوط." }, 400);
  if (
    ["create_owner", "publish_owner", "archive_owner", "restore_owner"].includes(body.action) &&
    role !== "owner"
  ) {
    return ownerJson({ error: "إنشاء ونشر وأرشفة اختبار باسم المالك للمالك بس." }, 403);
  }
  const admin = createAdminClient();

  if (body.action === "create_owner") {
    const parsed = createOwnerSchema.safeParse(body);
    if (!parsed.success) {
      return ownerJson({ error: "بيانات الاختبار مش مظبوطة: عنوان واختيار أسئلة على الأقل." }, 400);
    }
    const { title, type, ids, pointsPerQuestion, deadline } = parsed.data;

    const { data, error } = await anyTable(admin, "question_bank")
      .select("id, question, options, correct_index, model_answer, explanation, answer_status, has_figure, needs_figure")
      .in("id", ids)
      .abortSignal(ownerTimeout(10000));
    if (error) return ownerJson({ error: "مقدرناش نقرا الأسئلة المختارة من البنك." }, 500);

    const built = buildOwnerQuizRows(ids, data ?? [], pointsPerQuestion);
    if (!built.ok) return ownerJson({ error: built.error, invalid_ids: built.invalidIds }, 422);

    const { data: created, error: insertError } = await anyTable(admin, "assessments")
      .insert({
        teacher_id: null,
        group_id: null,
        owner_id: actorId,
        owner_status: "draft",
        published_at: null,
        title,
        type,
        total_marks: built.totalMarks,
        mark_scheme_url: null,
        ai_rubric: null,
        answer_mode: "mcq",
        deadline: deadline ?? null,
        archived_at: null,
      })
      .select("id")
      .abortSignal(ownerTimeout())
      .single();
    if (insertError || !created?.id) {
      if (isMissingOwnerSchemaError(insertError?.message)) return migrationPending();
      await auditOwnerAction({
        action: "owner.quizzes.create_owner",
        entityType: "assessment",
        actorId,
        outcome: "failure",
        details: { reason: insertError?.message ?? "insert failed", questions: ids.length },
      });
      return ownerJson({ error: "مقدرناش نحفظ الاختبار. جرّب تاني." }, 500);
    }

    let { error: questionsError } = await anyTable(admin, "assessment_questions")
      .insert(built.rows.map((row) => ({ assessment_id: created.id, ...row })))
      .abortSignal(ownerTimeout(10000));
    if (questionsError && /explanation/.test(questionsError.message ?? "")) {
      // قبل هجرة 086: الشرح بيتحفظ في model_answer لو فاضي بدل ما يضيع.
      ({ error: questionsError } = await anyTable(admin, "assessment_questions")
        .insert(
          built.rows.map(({ explanation, ...row }) => ({
            assessment_id: created.id,
            ...row,
            model_answer: row.model_answer ?? explanation,
          }))
        )
        .abortSignal(ownerTimeout(10000)));
    }
    if (questionsError) {
      // تعويض منطقي: أرشفة المسودة الفارغة بدل حذفها أو تركها نصف محفوظة.
      await anyTable(admin, "assessments")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", created.id)
        .eq("owner_id", actorId)
        .abortSignal(ownerTimeout())
        .then(
          () => undefined,
          () => undefined
        );
      await auditOwnerAction({
        action: "owner.quizzes.create_owner",
        entityType: "assessment",
        entityId: created.id,
        actorId,
        outcome: "failure",
        details: { reason: questionsError.message, compensated: "archived_empty_draft" },
      });
      if (isMissingOwnerSchemaError(questionsError.message)) return migrationPending();
      return ownerJson({ error: "الأسئلة ما اتحفظتش، فالمسودة اتأرشفت. جرّب تاني." }, 500);
    }

    await auditOwnerAction({
      action: "owner.quizzes.create_owner",
      entityType: "assessment",
      entityId: created.id,
      actorId,
      details: {
        title,
        type,
        questions: built.rows.length,
        total_marks: built.totalMarks,
        held_questions: built.heldCount,
      },
    });
    return ownerJson(
      {
        ok: true,
        id: created.id,
        status: "draft",
        questions: built.rows.length,
        total_marks: built.totalMarks,
        held_questions: built.heldCount,
        warning:
          built.heldCount > 0
            ? `اتحفظت مسودة للمالك بس، وفيها ${built.heldCount} سؤال حالته مش قابلة للخدمة — النشر هيقف لحد ما يتشال أو حالته تتغير بترخيص موثق.`
            : null,
      },
      201
    );
  }

  if (
    body.action === "publish_owner" ||
    body.action === "archive_owner" ||
    body.action === "restore_owner"
  ) {
    const parsed = ownerIdSchema.safeParse(body);
    if (!parsed.success) return ownerJson({ error: "معرّف الاختبار مش مظبوط." }, 400);
    const { action, id } = parsed.data;

    const { data: quiz, error: readError } = await anyTable(admin, "assessments")
      .select("id, title, owner_status, archived_at")
      .eq("id", id)
      .eq("owner_id", actorId)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (readError) {
      if (isMissingOwnerSchemaError(readError.message)) return migrationPending();
      return ownerJson({ error: "مقدرناش نقرا الاختبار دلوقتي." }, 500);
    }
    if (!quiz) return ownerJson({ error: "الاختبار مش موجود." }, 404);

    if (action === "publish_owner") {
      if (quiz.archived_at) {
        return ownerJson({ error: "الاختبار مؤرشف. استرجعه الأول قبل النشر." }, 409);
      }
      const { data: linked, error: linkedError } = await anyTable(admin, "assessment_questions")
        .select("bank_question_id")
        .eq("assessment_id", id)
        .limit(500)
        .abortSignal(ownerTimeout(8000));
      if (linkedError) return ownerJson({ error: "مقدرناش نفحص أسئلة الاختبار قبل النشر." }, 500);
      const bankIds = ((linked ?? []) as Record<string, unknown>[])
        .map((row) => row.bank_question_id)
        .filter((value): value is string => typeof value === "string");
      const statusById = new Map<string, string | null>();
      if (bankIds.length > 0) {
        const { data: bankRows, error: bankError } = await anyTable(admin, "question_bank")
          .select("id, answer_status")
          .in("id", bankIds)
          .abortSignal(ownerTimeout(8000));
        if (bankError) return ownerJson({ error: "مقدرناش نفحص حالة الأسئلة في البنك." }, 500);
        for (const row of (bankRows ?? []) as Record<string, unknown>[]) {
          statusById.set(String(row.id), (row.answer_status as string | null) ?? null);
        }
      }
      const blockers = publishBlockers(
        ((linked ?? []) as Record<string, unknown>[]).map((row) => ({
          bank_question_id: (row.bank_question_id as string | null) ?? null,
          answer_status: row.bank_question_id
            ? (statusById.get(String(row.bank_question_id)) ?? null)
            : null,
        }))
      );
      if (blockers.length > 0) {
        await auditOwnerAction({
          action: "owner.quizzes.publish_owner",
          entityType: "assessment",
          entityId: id,
          actorId,
          outcome: "blocked",
          details: { blockers },
        });
        return ownerJson({ error: blockers.join(" "), blockers }, 422);
      }
      const { error: updateError } = await anyTable(admin, "assessments")
        .update({ owner_status: "published", published_at: new Date().toISOString() })
        .eq("id", id)
        .eq("owner_id", actorId)
        .abortSignal(ownerTimeout());
      if (updateError) return ownerJson({ error: "مقدرناش ننشر الاختبار. جرّب تاني." }, 500);
      await auditOwnerAction({
        action: "owner.quizzes.publish_owner",
        entityType: "assessment",
        entityId: id,
        actorId,
        details: { title: quiz.title, questions: (linked ?? []).length },
      });
      return ownerJson({ ok: true, id, status: "published" });
    }

    const archivedAt = action === "archive_owner" ? new Date().toISOString() : null;
    const { error: updateError } = await anyTable(admin, "assessments")
      .update({ archived_at: archivedAt })
      .eq("id", id)
      .eq("owner_id", actorId)
      .abortSignal(ownerTimeout());
    if (updateError) return ownerJson({ error: "مقدرناش نحدّث حالة الاختبار. جرّب تاني." }, 500);
    await auditOwnerAction({
      action: `owner.quizzes.${action}`,
      entityType: "assessment",
      entityId: id,
      actorId,
      details: { title: quiz.title },
    });
    return ownerJson({ ok: true, id, archived: action === "archive_owner" });
  }

  if (body.action === "copy") {
    const parsed = copySchema.safeParse(body);
    if (!parsed.success) return ownerJson({ error: "معرّف التقييم مش مظبوط." }, 400);
    const { id } = parsed.data;

    const { data: original, error: readError } = await anyTable(admin, "assessments")
      .select(
        "id, teacher_id, group_id, owner_id, title, type, total_marks, mark_scheme_url, ai_rubric, answer_mode"
      )
      .eq("id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (readError || !original) {
      // قبل migration 050 عمود owner_id مش موجود: ارجع للنسخ القديم للمدرسين.
      if (readError && isMissingOwnerSchemaError(readError.message)) {
        const { data: legacy } = await anyTable(admin, "assessments")
          .select("id, teacher_id, group_id, title, type, total_marks, mark_scheme_url, ai_rubric, answer_mode")
          .eq("id", id)
          .abortSignal(ownerTimeout())
          .maybeSingle();
        if (!legacy) return ownerJson({ error: "التقييم مش موجود." }, 404);
        return copyAssessment(admin, actorId, legacy as Record<string, unknown>, false);
      }
      return ownerJson({ error: "التقييم مش موجود." }, 404);
    }
    return copyAssessment(
      admin,
      actorId,
      original as Record<string, unknown>,
      Boolean((original as Record<string, unknown>).owner_id)
    );
  }

  if (body.action === "export_builder") {
    const parsed = exportSchema.safeParse(body);
    if (!parsed.success) return ownerJson({ error: "اختيار الأسئلة مش مظبوط." }, 400);
    const { ids, format, title } = parsed.data;

    const { data, error } = await anyTable(admin, "question_bank")
      .select(BANK_COLUMNS)
      .in("id", ids)
      .abortSignal(ownerTimeout(8000));
    if (error) return ownerJson({ error: "مقدرناش نقرا الأسئلة المختارة." }, 500);

    const byId = new Map(((data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), row]));
    const ordered = (
      ids.map((id) => byId.get(id)).filter(Boolean) as Record<string, unknown>[]
    ).map((row): Record<string, unknown> => ({ ...row, explanation: bankExplanation(row) }));

    await auditOwnerAction({
      action: "owner.quizzes.export_builder",
      entityType: "question_bank",
      actorId,
      details: { count: ordered.length, format, title: title ?? null },
    });

    if (format === "json") {
      return new Response(
        JSON.stringify(
          { title: title ?? "اختبار من بنك الأسئلة", exported_at: new Date().toISOString(), questions: ordered },
          null,
          2
        ),
        {
          headers: {
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex",
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": 'attachment; filename="owner-quiz.json"',
          },
        }
      );
    }
    return csvResponse(
      "owner-quiz.csv",
      ["الترتيب", "المادة", "الموضوع", "المستوى", "النوع", "السؤال", "الاختيارات", "رقم الإجابة الصحيحة", "الشرح", "حالة الإجابة", "المصدر"],
      ordered.map((row, index) => [
        index + 1,
        String(row.subject ?? ""),
        String(row.topic ?? ""),
        String(row.level ?? ""),
        String(row.format ?? ""),
        String(row.question ?? ""),
        Array.isArray(row.options) ? row.options.join(" | ") : "",
        typeof row.correct_index === "number" ? row.correct_index + 1 : "",
        String(row.explanation ?? ""),
        String(row.answer_status ?? ""),
        String(row.source_book ?? ""),
      ])
    );
  }

  return ownerJson({ error: "إجراء غير معروف." }, 400);
}

async function copyAssessment(
  admin: ReturnType<typeof createAdminClient>,
  actorId: string,
  source: Record<string, unknown>,
  isOwnerSource: boolean
) {
  const id = String(source.id);
  const insert = isOwnerSource
    ? {
        teacher_id: null,
        group_id: null,
        owner_id: actorId,
        owner_status: "draft",
        published_at: null,
        title: `${String(source.title ?? "اختبار")} (نسخة)`,
        type: source.type,
        total_marks: source.total_marks,
        mark_scheme_url: null,
        ai_rubric: null,
        answer_mode: source.answer_mode ?? "mcq",
        deadline: null,
        archived_at: null,
      }
    : {
        teacher_id: source.teacher_id,
        group_id: source.group_id ?? null,
        title: `${String(source.title ?? "تقييم")} (نسخة)`,
        type: source.type,
        total_marks: source.total_marks,
        mark_scheme_url: source.mark_scheme_url ?? null,
        ai_rubric: source.ai_rubric ?? null,
        answer_mode: source.answer_mode ?? null,
        deadline: null,
        archived_at: null,
      };

  const { data: created, error: insertError } = await anyTable(admin, "assessments")
    .insert(insert)
    .select("id")
    .abortSignal(ownerTimeout())
    .single();
  if (insertError || !created?.id) {
    await auditOwnerAction({
      action: "owner.quizzes.copy",
      entityType: "assessment",
      entityId: id,
      actorId,
      outcome: "failure",
      details: { reason: insertError?.message ?? "insert failed" },
    });
    return ownerJson({ error: "مقدرناش نعمل النسخة. جرّب تاني." }, 500);
  }

  const { data: questions, error: questionsError } = await anyTable(admin, "assessment_questions")
    .select("position, prompt, options, correct_index, points, question_type, model_answer, explanation, bank_question_id")
    .eq("assessment_id", id)
    .order("position", { ascending: true })
    .limit(500)
    .abortSignal(ownerTimeout());

  let copiedQuestions = 0;
  let questionsWarning: string | null = null;
  if (questionsError) {
    // قبل 050/086 أعمدة الرابط/الشرح مش موجودة: أعد القراءة من غيرها.
    const retry = /explanation|question_type/.test(questionsError.message ?? "")
      ? await anyTable(admin, "assessment_questions")
          .select("position, prompt, options, correct_index, points, model_answer, bank_question_id")
          .eq("assessment_id", id)
          .order("position", { ascending: true })
          .limit(500)
          .abortSignal(ownerTimeout())
      : isMissingOwnerSchemaError(questionsError.message)
        ? await anyTable(admin, "assessment_questions")
            .select("position, prompt, options, correct_index, points")
            .eq("assessment_id", id)
            .order("position", { ascending: true })
            .limit(500)
            .abortSignal(ownerTimeout())
        : null;
    if (!retry || retry.error) {
      questionsWarning = "النسخة اتعملت لكن قراءة أسئلة الأصلي فشلت، فالنسخة من غير أسئلة إلكترونية.";
    } else {
      copiedQuestions = await insertCopiedQuestions(admin, created.id, retry.data ?? []);
      if (copiedQuestions < 0) {
        questionsWarning = "النسخة اتعملت لكن نسخ الأسئلة الإلكترونية فشل، فالنسخة من غيرها.";
        copiedQuestions = 0;
      }
    }
  } else if ((questions ?? []).length > 0) {
    copiedQuestions = await insertCopiedQuestions(admin, created.id, questions ?? []);
    if (copiedQuestions < 0) {
      questionsWarning = "النسخة اتعملت لكن نسخ الأسئلة الإلكترونية فشل، فالنسخة من غيرها.";
      copiedQuestions = 0;
    }
  }

  await auditOwnerAction({
    action: "owner.quizzes.copy",
    entityType: "assessment",
    entityId: created.id,
    actorId,
    outcome: questionsWarning ? "failure" : "success",
    details: {
      source_id: id,
      teacher_id: source.teacher_id ?? null,
      owner_copy: isOwnerSource,
      copied_questions: copiedQuestions,
      warning: questionsWarning,
    },
  });
  return ownerJson({ ok: true, id: created.id, copied_questions: copiedQuestions, warning: questionsWarning });
}

async function insertCopiedQuestions(
  admin: ReturnType<typeof createAdminClient>,
  assessmentId: string,
  questions: Record<string, unknown>[]
): Promise<number> {
  if (questions.length === 0) return 0;
  const rows = questions.map((row) => ({
    assessment_id: assessmentId,
    position: row.position,
    prompt: row.prompt,
    options: row.options,
    correct_index: row.correct_index,
    points: row.points,
    ...(row.question_type ? { question_type: row.question_type } : {}),
    ...(row.model_answer ? { model_answer: row.model_answer } : {}),
    ...(row.explanation ? { explanation: row.explanation } : {}),
    ...(row.bank_question_id ? { bank_question_id: row.bank_question_id } : {}),
  }));
  let { error } = await anyTable(admin, "assessment_questions")
    .insert(rows)
    .abortSignal(ownerTimeout());
  if (error && /explanation/.test(error.message ?? "")) {
    const legacyRows = rows.map(({ explanation, ...row }) => ({
      ...row,
      model_answer: row.model_answer ?? explanation,
    }));
    ({ error } = await anyTable(admin, "assessment_questions")
      .insert(legacyRows)
      .abortSignal(ownerTimeout()));
  }
  return error ? -1 : rows.length;
}
