import { z } from "zod";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApi, likePattern } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * اختبارات المالك:
 * - GET ?view=bank : بحث خفيف في بنك الأسئلة لمنشئ الاختبار (limit صغير).
 * - POST action=copy : نسخ تقييم مدرس موجود بأسئلته (الأصلي لا يُمس).
 * - POST action=export_builder : تصدير أسئلة مختارة CSV/JSON.
 *
 * حفظ اختبار باسم المالك نفسه غير ممكن بالسكيما الحالية:
 * assessments.teacher_id إلزامي (NOT NULL + FK إلى teachers)،
 * فالمنشئ يصدّر أو ينسخ تقييمًا موجودًا بدل اختراع سكيما.
 */

const BANK_COLUMNS =
  "id, subject, topic, level, format, question, options, correct_index, explanation, answer_status, source_book";

export async function GET(request: Request) {
  const denied = await guardOwnerApi(request, "quizzes.view");
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  if (params.get("view") !== "bank") return ownerJson({ error: "طلب غير معروف." }, 400);

  const q = cleanParam(params.get("q") ?? undefined, 200);
  const subject = cleanParam(params.get("subject") ?? undefined);
  const topic = cleanParam(params.get("topic") ?? undefined);
  const level = cleanParam(params.get("level") ?? undefined, 40);
  const format = cleanParam(params.get("format") ?? undefined, 40);

  const admin = createAdminClient();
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
  return ownerJson({ ok: true, questions: data ?? [] });
}

const copySchema = z.object({ action: z.literal("copy"), id: z.string().uuid() });
const exportSchema = z.object({
  action: z.literal("export_builder"),
  ids: z.array(z.string().uuid()).min(1).max(200),
  format: z.enum(["csv", "json"]),
  title: z.string().trim().max(160).optional(),
});

export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, "quizzes.manage");
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { action?: string } | null;
  if (!body?.action) return ownerJson({ error: "الطلب مش مظبوط." }, 400);
  const admin = createAdminClient();

  if (body.action === "copy") {
    const parsed = copySchema.safeParse(body);
    if (!parsed.success) return ownerJson({ error: "معرّف التقييم مش مظبوط." }, 400);
    const { id } = parsed.data;

    const { data: original, error: readError } = await anyTable(admin, "assessments")
      .select("id, teacher_id, group_id, title, type, total_marks, mark_scheme_url, ai_rubric, answer_mode")
      .eq("id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (readError || !original) return ownerJson({ error: "التقييم مش موجود." }, 404);
    const source = original as Record<string, unknown>;

    const { data: created, error: insertError } = await anyTable(admin, "assessments")
      .insert({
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
      })
      .select("id")
      .abortSignal(ownerTimeout())
      .single();
    if (insertError || !created?.id) {
      await auditOwnerAction({
        action: "owner.quizzes.copy",
        entityType: "assessment",
        entityId: id,
        outcome: "failure",
        details: { reason: insertError?.message ?? "insert failed" },
      });
      return ownerJson({ error: "مقدرناش نعمل النسخة. جرّب تاني." }, 500);
    }

    const { data: questions, error: questionsError } = await anyTable(admin, "assessment_questions")
      .select("position, prompt, options, correct_index, points")
      .eq("assessment_id", id)
      .order("position", { ascending: true })
      .limit(500)
      .abortSignal(ownerTimeout());

    let copiedQuestions = 0;
    let questionsWarning: string | null = null;
    if (questionsError) {
      questionsWarning = "النسخة اتعملت لكن قراءة أسئلة الأصلي فشلت، فالنسخة من غير أسئلة إلكترونية.";
    } else if ((questions ?? []).length > 0) {
      const rows = (questions as Record<string, unknown>[]).map((row) => ({
        assessment_id: created.id,
        position: row.position,
        prompt: row.prompt,
        options: row.options,
        correct_index: row.correct_index,
        points: row.points,
      }));
      const { error: copyError } = await anyTable(admin, "assessment_questions")
        .insert(rows)
        .abortSignal(ownerTimeout());
      if (copyError) {
        questionsWarning = "النسخة اتعملت لكن نسخ الأسئلة الإلكترونية فشل، فالنسخة من غيرها.";
      } else {
        copiedQuestions = rows.length;
      }
    }

    await auditOwnerAction({
      action: "owner.quizzes.copy",
      entityType: "assessment",
      entityId: created.id,
      outcome: questionsWarning ? "failure" : "success",
      details: { source_id: id, teacher_id: source.teacher_id, copied_questions: copiedQuestions, warning: questionsWarning },
    });
    return ownerJson({ ok: true, id: created.id, copied_questions: copiedQuestions, warning: questionsWarning });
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
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean) as Record<string, unknown>[];

    await auditOwnerAction({
      action: "owner.quizzes.export_builder",
      entityType: "question_bank",
      details: { count: ordered.length, format, title: title ?? null },
    });

    if (format === "json") {
      return new Response(
        JSON.stringify({ title: title ?? "اختبار من بنك الأسئلة", exported_at: new Date().toISOString(), questions: ordered }, null, 2),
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
