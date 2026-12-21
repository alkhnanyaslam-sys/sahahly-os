import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { coachReply } from "@/lib/gemini";
import { coachSystemPrompt, openingInstruction, type CoachItem } from "@/lib/prompts/coach";

export const dynamic = "force-dynamic";

/**
 * المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * طلب صاحب المنصة (21 ديسمبر): التحليل بييجي للطالب من نفسه أول ما يفتح، وبعدها
 * بيسأل عن أي سؤال. الإجابة الصح بتتقرأ من صف البنك اللي الكويز اتولّد منه -
 * الشات مش مصدر حقيقة تاني، وممنوع يستنتج إجابة غير اللي في الصف.
 */

const bodySchema = z.object({
  question: z.string().trim().max(600).optional(),
  itemNumber: z.number().int().min(1).max(200).optional(),
});

interface SessionQuestion {
  id: number;
  question: string;
  options?: string[];
  correct_index?: number | null;
  format?: string;
  answer_status?: string | null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: "البيانات مش مظبوطة." }, { status: 400 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });

  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("quiz_sessions")
    .select("id, user_id, subject, questions, answers")
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (error) return Response.json({ error: "مقدرناش نقرا الكويز دلوقتي." }, { status: 500 });
  if (!session) return Response.json({ error: "الكويز ده مش موجود." }, { status: 404 });

  const questions = (session.questions ?? []) as SessionQuestion[];
  const answers = (session.answers ?? {}) as Record<string, number | string>;

  const items: CoachItem[] = questions.map((q, index) => ({
    id: String(q.id),
    number: index + 1,
    question: q.question,
    options: Array.isArray(q.options) ? q.options : [],
    correct_index: typeof q.correct_index === "number" ? q.correct_index : null,
    chosen: answers[String(q.id)] ?? null,
    format: q.format ?? "mcq",
    answer_status: q.answer_status ?? null,
  }));

  if (items.length === 0) return Response.json({ error: "الكويز ده مفيهوش أسئلة." }, { status: 400 });

  const target = parsed.data.itemNumber ? items.find((i) => i.number === parsed.data.itemNumber) : undefined;
  const asked = [
    target ? `الطالب واقف على سؤال ${target.number}: ${target.question}` : "",
    parsed.data.question ?? "",
  ]
    .filter(Boolean)
    .join("\n");

  const subject = session.subject ?? "";
  const system = coachSystemPrompt({ subject, items });
  const instruction = asked || openingInstruction({ subject, items });

  try {
    const text = await coachReply({ prompt: `${system}\n\n---\n${instruction}` });
    if (!text) return Response.json({ error: "المدرّس مقدرش يكتب دلوقتي." }, { status: 502 });
    return Response.json({ reply: text, opening: !asked });
  } catch {
    return Response.json({ error: "المدرّس مش متاح دلوقتي. جرّب تاني بعد شوية." }, { status: 502 });
  }
}
