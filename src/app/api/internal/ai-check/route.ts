import crypto from "node:crypto";
import { generateQuizQuestions } from "@/lib/gemini";
import { allowRequest, clientKey } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * فحص داخلي لمزوّد الذكاء الاصطناعي.
 *
 * بيمشي على نفس مسار الراوتر اللي الطالب بيستخدمه (generateQuizQuestions)
 * وبيرجّع مين اللي رد فعلًا. مقفول على INTERNAL_API_SECRET، ومش بيلمس
 * قاعدة البيانات ولا رصيد أي طالب.
 */
export async function GET(request: Request) {
  if (!(await allowRequest("internal-ai-check", clientKey(request), 3600, 30))) {
    return new Response("too many requests", { status: 429 });
  }
  const secret = process.env.AI_CHECK_SECRET ?? process.env.INTERNAL_API_SECRET;
  const provided = request.headers.get("x-internal-secret") ?? "";
  const matches = Boolean(secret) && provided.length === secret!.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(secret!));
  if (!matches) {
    return new Response("forbidden", { status: 403 });
  }

  const startedAt = Date.now();
  try {
    const result = await generateQuizQuestions({
      subject: "الفيزياء",
      topic: "الحركة في خط مستقيم",
      difficulty: "easy",
      questionCount: 3,
      languageName: "العربية",
      age: 17,
      formats: ["mcq"],
      sourceText: null,
    });
    return Response.json({
      ok: true,
      ms: Date.now() - startedAt,
      count: result.questions.length,
      first_question: result.questions[0]?.question ?? null,
      options_count: result.questions[0]?.options?.length ?? 0,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        ms: Date.now() - startedAt,
        error: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300),
      },
      { status: 502 }
    );
  }
}
