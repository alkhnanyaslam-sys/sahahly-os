import { GoogleGenAI } from "@google/genai";
import { cappedViewport } from "@/lib/pdf-render";
import { assertAiGlobalDailyCap } from "@/lib/ai-global-cap";

/**
 * قراءة ملف PDF بالرؤية لما النص المستخرج يطلع تالف.
 *
 * السبب: نصوص عربي كتير في PDFs المستخرجة بتطلع أشكال عرض معزولة أو بترتيب
 * بصري («هماذج جدز ٍبيت» بدل «نماذج تدريب»)، والتقييم عليها بيدي صفر لطالب
 * رفع ملف سليم. الرؤية بتقرا الصفحة زي ما الطالب شايفها.
 *
 * مفيش مزوّد بيرد = الملف يروح مراجعة بشرية بسبب مكتوب، مش انهيار.
 * كل صفحة نداء منطقي على سقف الإنفاق العالمي اليومي (ai-global-cap)،
 * بيتحسب قبل رسم الصفحة؛ بلوغ السقف بيرمي وبيتحول لمراجعة بشرية عند
 * المستدعي زي أي عطل رؤية.
 */

const VISION_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-latest"];

/** الرؤية بتاخد ~13 ثانية للصفحة، فبنقرا ٤ صفحات بالتوازي. */
const CONCURRENCY = 4;

export interface VisionTranscript {
  text: string;
  pages: number;
  totalPages: number;
  calls: number;
  model: string;
  ms: number;
}

export async function transcribePdfWithVision(
  bytes: Uint8Array,
  options: { maxPages?: number; budgetMs?: number } = {}
): Promise<VisionTranscript> {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) throw new Error("مسار الرؤية مش متاح: GEMINI_API_KEY غير مضبوط.");

  const maxPages = options.maxPages && options.maxPages > 0 ? options.maxPages : 8;
  const budgetMs = options.budgetMs ?? 55000;
  const startedAt = Date.now();

  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  // pdfjs بينقل الـbuffer للـworker، والـbuffer اللي جاي من التخزين ممكن يكون
  // شريحة من Buffer مش قابلة للنقل ("Cannot transfer object of unsupported type").
  // نسخة مستقلة بتحل ده.
  const standalone = bytes.slice().buffer as ArrayBuffer;
  const task = pdfjs.getDocument({
    data: standalone,
    useSystemFonts: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const totalPages = doc.numPages;
  const total = Math.min(totalPages, maxPages);
  const ai = new GoogleGenAI({ apiKey });

  let calls = 0;
  let modelUsed = "";

  const renderPage = async (n: number): Promise<string> => {
    const page = await doc.getPage(n);
    const viewport = cappedViewport(page, 2);
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport, canvas }).promise;
    const base64 = canvas.toBuffer("image/png").toString("base64");
    page.cleanup();
    return base64;
  };

  const transcribePage = async (n: number, base64: string): Promise<string> => {
    let lastError: unknown = null;
    for (const model of VISION_MODELS) {
      try {
        calls += 1;
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    "استخرج كل النص العربي في هذه الصفحة كما هو، سطرًا بسطر، بلا تعليق ولا ترجمة ولا تلخيص. " +
                    "لو الصفحة صورة أو رسم بلا نص، أعد سطرًا واحدًا: [صفحة بلا نص].",
                },
                { inlineData: { mimeType: "image/png", data: base64 } },
              ],
            },
          ],
          config: { temperature: 0, maxOutputTokens: 2048 },
        });
        const text = (response.text ?? "").trim();
        if (text.length === 0) throw new Error("رد فارغ من موديل الرؤية.");
        modelUsed = model;
        return text;
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(
      `مفيش مزوّد رؤية رد على الصفحة ${n}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
    );
  };

  try {
    const results: string[] = new Array(total).fill("");
    let next = 1;
    const worker = async () => {
      while (next <= total) {
        const n = next;
        next += 1;
        if (Date.now() - startedAt > budgetMs) {
          throw new Error("مسار الرؤية تجاوز الميزانية الزمنية قبل ما يخلص الملف.");
        }
        await assertAiGlobalDailyCap("contest_vision_transcribe");
        const base64 = await renderPage(n);
        results[n - 1] = await transcribePage(n, base64);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));
    return {
      text: results.filter(Boolean).join("\n\n"),
      pages: total,
      totalPages,
      calls,
      model: modelUsed,
      ms: Date.now() - startedAt,
    };
  } finally {
    if (typeof task.destroy === "function") await task.destroy();
  }
}
