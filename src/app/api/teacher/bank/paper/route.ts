import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import {
  selectPaper,
  type BankQuestion,
  type PaperRequest,
} from "@/lib/question-bank-paper";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(100),
  lesson_key: z.string().trim().max(200).nullable().optional(),
  format: z.string().trim().max(40).nullable().optional(),
  count: z.number().int().min(1).max(50),
  total_marks: z.number().min(1).max(200),
  allow_figures: z.boolean().optional(),
  official_only: z.boolean().optional(),
});

/**
 * ورقة من بنك الأسئلة.
 *
 * مفيش موديل في المسار ده خالص: اختيار وترتيب وحساب درجات. ولو البنك مش
 * كفاية، الرد بيقول النقص بالنص بدل ما يكمّل بتوليد — لأن ده قرار المالك:
 * ورقة ناقصة أهون من ورقة فيها سؤال متألّف.
 */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const input = parsed.data;
  const admin = createAdminClient();

  let query = admin
    .from("question_bank")
    .select(
      "id, subject, lesson_key, topic, stage, level, format, question, options, correct_index, model_answer, explanation, marks, has_figure, answer_status, source, source_url, source_page"
    )
    .eq("subject", input.subject)
    .limit(500);

  if (input.lesson_key) query = query.eq("lesson_key", input.lesson_key);
  if (input.format) query = query.eq("format", input.format);

  const { data, error } = await query;
  if (error) {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
  }

  const paperRequest: PaperRequest = {
    subject: input.subject,
    lessonKey: input.lesson_key ?? null,
    format: input.format ?? null,
    count: input.count,
    totalMarks: input.total_marks,
    allowFigures: input.allow_figures ?? false,
    officialOnly: input.official_only ?? false,
  };

  const result = selectPaper((data ?? []) as unknown as BankQuestion[], paperRequest);

  return Response.json(
    {
      ok: true,
      questions: result.questions.map((row) => ({
        id: row.id,
        question: row.question,
        options: row.options,
        answer: row.model_answer,
        marks: row.marks ?? 1,
        format: row.format,
        lesson_key: row.lesson_key,
        has_figure: row.has_figure,
        answer_status: row.answer_status,
        source: row.source,
        source_url: row.source_url,
        source_page: row.source_page,
      })),
      count: result.count,
      total_marks: result.totalMarks,
      shortfall: result.shortfall,
    },
    { status: 200 }
  );
}
