import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { generateParallelExams } from "@/lib/gemini";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * أداة داخلية للمقارنة بين موديلات جوجل على نفس نص الامتحان ونفس التعليمات.
 * محتاجة جلسة مدرس، ومابتغيّرش الموديل اللي المنصة شغالة بيه.
 */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return Response.json({ error: "لازم تسجيل دخول مدرس." }, { status: 401 });

  const { GoogleGenAI } = await import("@google/genai");
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "GEMINI_API_KEY مش مضبوط." }, { status: 500 });

  const ai = new GoogleGenAI({ apiKey: key });
  const names: string[] = [];
  const pager = await ai.models.list();
  for await (const model of pager) {
    if (model.name) names.push(model.name.replace(/^models\//, ""));
  }
  return Response.json({ count: names.length, models: names.sort() });
}

const bodySchema = z.object({
  models: z.array(z.string().min(3).max(80)).min(1).max(6),
  sourceText: z.string().min(20).max(20000),
  subject: z.string().max(80).optional(),
});

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if (!auth) return Response.json({ error: "لازم تسجيل دخول مدرس." }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }

  interface ExamShape {
    title: string;
    header: unknown;
    check_stats?: unknown;
    models: Array<{ questions: unknown[] }>;
  }

  const results = [];
  for (const model of parsed.data.models) {
    const startedAt = Date.now();
    let usage = { prompt: 0, output: 0, total: 0 };
    try {
      const result = (await generateParallelExams({
        sourceText: parsed.data.sourceText,
        subject: parsed.data.subject,
        modelsCount: 1,
        modelOverride: model,
        onUsage: (u) => {
          usage = u;
        },
      })) as unknown as ExamShape;
      results.push({
        model,
        ok: true,
        ms: Date.now() - startedAt,
        usage,
        title: result.title,
        header: result.header,
        check_stats: result.check_stats,
        questions: result.models[0]?.questions ?? [],
      });
    } catch (error) {
      results.push({
        model,
        ok: false,
        ms: Date.now() - startedAt,
        usage,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return Response.json({ results });
}
