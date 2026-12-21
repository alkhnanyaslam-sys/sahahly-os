import { GoogleGenAI } from "@google/genai";

/**
 * قراءة ملف PDF بالرؤية لما النص المستخرج يطلع تالف.
 *
 * السبب: نصوص عربي كتير في PDFs المستخرجة بتطلع أشكال عرض معزولة أو بترتيب
 * بصري، والتقييم عليها بيدي صفر لطالب رفع ملف سليم. الرؤية بتقرا الصفحة زي ما
 * الطالب شايفها.
 *
 * مفيش مزوّد بيرد = الملف يروح مراجعة بشرية بسبب مكتوب، مش انهيار.
 */

const VISION_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-latest"];

export interface VisionTranscript {
  text: string;
  pages: number;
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

  const maxPages = options.maxPages && options.maxPages > 0 ? options.maxPages : 12;
  const budgetMs = options.budgetMs ?? 60000;
  const startedAt = Date.now();

  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const task = pdfjs.getDocument({
    data: bytes,
    useSystemFonts: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, maxPages);
  const ai = new GoogleGenAI({ apiKey });

  const pages: string[] = [];
  let calls = 0;
  let modelUsed = "";

  try {
    for (let n = 1; n <= total; n += 1) {
      if (Date.now() - startedAt > budgetMs) {
        throw new Error("مسار الرؤية تجاوز الميزانية الزمنية قبل ما يخلص الملف.");
      }
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext("2d"), viewport, canvas }).promise;
      const base64 = canvas.toBuffer("image/png").toString("base64");
      page.cleanup();

      let pageText = "";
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
          pageText = text;
          modelUsed = model;
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!pageText) {
        throw new Error(
          `مفيش مزوّد رؤية رد على الصفحة ${n}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
        );
      }
      pages.push(pageText);
    }
  } finally {
    if (typeof task.destroy === "function") await task.destroy();
  }

  return { text: pages.join("\n\n"), pages: total, calls, model: modelUsed, ms: Date.now() - startedAt };
}
