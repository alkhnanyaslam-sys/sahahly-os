import { generateQuizQuestions } from "@/lib/gemini";
import { createAdminClient } from "@/lib/supabase/server";
import { logAiRequest } from "@/lib/ai-router";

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
  const secret = process.env.AI_CHECK_SECRET ?? process.env.INTERNAL_API_SECRET;
  if (!secret || request.headers.get("x-internal-secret") !== secret) {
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
    // فحص إدخال السجل: بيرجّع رسالة الخطأ الحقيقية بدل ما ندوّر عليها في اللوج.
    let logError: string | null = null;
    try {
      const admin = createAdminClient();
      // eslint-disable-next-line
      const { error } = await (admin.from("ai_provider_log") as any).insert({
        feature: "probe-route",
        provider: "google",
        model: "probe",
        attempts: [],
        outcome: "ok",
      });
      logError = error ? `${error.code ?? "no-code"}: ${error.message}` : null;
    } catch (error) {
      logError = `threw: ${error instanceof Error ? error.message : String(error)}`;
    }

    const routerLogError = await logAiRequest({
      feature: "probe-logai",
      provider: "google",
      model: "probe",
      attempts: [],
      outcome: "ok",
    });

    return Response.json({
      ok: true,
      log_error: logError,
      router_log_error: routerLogError,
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
