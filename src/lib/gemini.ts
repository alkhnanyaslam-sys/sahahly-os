import { GoogleGenAI, Type } from "@google/genai";
import { modulePrompt } from "@/lib/prompts/modules";
import { gateExamHeader, headerGateNote } from "@/lib/exam-header-gate";
import { findQuestionTextProblems, textProblemNote } from "@/lib/exam-text-guard";
import { checkScripture, loadQuranCorpus } from "@/lib/exam-scripture-guard";
import { verifyQuestionsSemantically } from "@/lib/exam-verifier";
import { z } from "zod";
import type { AiRubric, BoundingBox } from "@/types/database";
import { dedupeSummaryLists } from "@/lib/summary-ground";
import {
  shouldRepairSummary,
  summaryCompletenessIssues,
  summaryMinimums,
  summaryRepairInstruction,
  type SummaryKindId,
} from "@/lib/summary-repair-core";
import { reconcileQuestionMarks } from "@/lib/grading-marks";
import { aiErrorCode } from "@/lib/ai-errors";
import {
  failoverAcrossProviders,
  geminiSchemaToJsonSchema,
  logAiRequest,
  type AttemptRecord,
} from "@/lib/ai-router";
import { assertAiGlobalDailyCap } from "@/lib/ai-global-cap";
import { checkQuestion, normalizeExamNotation, type CheckStatus } from "@/lib/exam-check";
import { gateFigureReference } from "@/lib/exam-figure-gate";
import { SHARED_VOICE_RULES } from "@/lib/prompts/voice";
import { BAND_CRITERIA, BAND_LABELS, type DifficultyBand } from "@/lib/quiz-mix-core";

/**
 * الموديل الأساسي. جوجل بتوقف الموديلات القديمة نهائيًا (404 NOT_FOUND)، فالتثبيت
 * على موديل واحد معناه إن المولّد كله يقف في يوم من غير ما حد يلمس الكود.
 */
const DEFAULT_MODEL = "gemini-3.1-flash-lite";

/** موديلات بديلة تُجرَّب بالترتيب لو الأساسي رجع عطلًا مؤقتًا أو اتوقف. */
// 2.5 اتشالت من السلسلة: بترجع 404 «no longer available to new users»، فكانت
// بتتجرّب كملاذ أخير وتفشل دائمًا - محاولة ضايعة ووقت زيادة في أطول لحظة.
const FALLBACK_MODELS = ["gemini-3.5-flash-lite"];

/** موديلات جوجل وقفتها: متغير البيئة مش مسموح يرجّعنا لها. */
const RETIRED_MODELS = new Set(["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]);

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("متغير البيئة GEMINI_API_KEY غير مضبوط.");
  }
  return new GoogleGenAI({ apiKey });
}

export function getModel(): string {
  const env = (process.env.GEMINI_MODEL ?? "").trim();
  if (!env) return DEFAULT_MODEL;
  if (RETIRED_MODELS.has(env)) {
    console.warn(`[gemini] GEMINI_MODEL=${env} موديل متوقف، تم تجاهله واستخدام ${DEFAULT_MODEL}`);
    return DEFAULT_MODEL;
  }
  return env;
}

/**
 * سلسلة الموديلات: الأساسي ثم البدائل، بلا تكرار.
 * AI_GOOGLE_MODELS بيستبدل السلسلة كلها — بيتستخدم في اختبار تعطّل المزوّد
 * (موديل مش موجود) عشان نتأكد إن الراوتر بينقل لGroq فعلًا. لو المتغير مش
 * مضبوط، السلوك الافتراضي زي ما هو.
 */
function modelChain(): string[] {
  const override = (process.env.AI_GOOGLE_MODELS ?? "").trim();
  if (override) {
    const list = override.split(",").map((m) => m.trim()).filter(Boolean);
    if (list.length > 0) return list;
  }
  return Array.from(new Set([getModel(), ...FALLBACK_MODELS]));
}

/** ملف يُرسل للنموذج: إما صورة أو PDF بصيغة base64. */
export interface InlineFile {
  mimeType: string;
  base64: string;
}

/**
 * يحمّل ملفًا من رابط (Supabase signed URL مثلًا) ويحوّله إلى base64.
 */
const INLINE_FILE_MAX_BYTES = 16 * 1024 * 1024;
const INLINE_FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function fetchAsInlineFile(url: string): Promise<InlineFile> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    throw new Error(`تعذر تحميل الملف (${response.status}).`);
  }
  const contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
    "application/octet-stream";
  // النوع والحجم من الرد نفسه قبل التحميل الكامل: ملف متلاعب في التخزين
  // ما يتحمّلش بلا سقف في ذاكرة الدالة ولا يتبعت للموديل بنوع غريب.
  if (!INLINE_FILE_TYPES.has(contentType) && contentType !== "application/octet-stream") {
    throw new Error(`نوع الملف مش مدعوم للإرسال للموديل (${contentType}).`);
  }
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > INLINE_FILE_MAX_BYTES) {
    throw new Error("الملف أكبر من حد الإرسال للموديل.");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > INLINE_FILE_MAX_BYTES) {
    throw new Error("الملف أكبر من حد الإرسال للموديل.");
  }
  // التخزين أحيانًا بيرجع octet-stream: النوع الحقيقي من توقيع البايتات.
  let mimeType = contentType;
  if (mimeType === "application/octet-stream") {
    mimeType =
      buffer.subarray(0, 5).toString("latin1") === "%PDF-"
        ? "application/pdf"
        : buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
          ? "image/jpeg"
          : buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
            ? "image/png"
            : buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
                buffer.subarray(8, 12).toString("latin1") === "WEBP"
              ? "image/webp"
              : "";
    if (!mimeType) throw new Error("نوع الملف مش مدعوم للإرسال للموديل.");
  }
  return { mimeType, base64: buffer.toString("base64") };
}

function filePart(file: InlineFile) {
  return { inlineData: { mimeType: file.mimeType, data: file.base64 } };
}

function parseJson<Schema extends z.ZodTypeAny>(
  text: string | undefined,
  schema: Schema
): z.output<Schema> {
  if (!text) {
    throw new Error("الخدمة مرجّعتش رد. جرّب تاني.");
  }
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  let raw: unknown;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    throw new Error("رد الذكاء الاصطناعي ليس JSON صالحًا.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("رد الذكاء الاصطناعي لا يطابق الصيغة المطلوبة.");
  }
  return parsed.data;
}

/* ------------------------------------------------------------------ */
/* التصحيح                                                              */
/* ------------------------------------------------------------------ */

const boundingBoxSchema = z
  .array(z.number())
  .length(4)
  .transform((v) => v.map((n) => Math.min(1000, Math.max(0, Math.round(n)))) as BoundingBox);

const gradedQuestionSchema = z.object({
  question_number: z.number().int(),
  topic_tag: z.string().default(""),
  max_mark: z.number().min(0),
  awarded_mark: z.number().min(0),
  is_correct: z.boolean(),
  ai_comment: z.string().default(""),
  page_index: z.number().int().min(0).default(0),
  bounding_box: boundingBoxSchema.nullable().default(null),
});

const gradingResultSchema = z.object({
  questions: z.array(gradedQuestionSchema).min(1),
  feedback_summary: z.string().default(""),
});

export type GradedQuestion = z.output<typeof gradedQuestionSchema>;
export type GradingResult = z.output<typeof gradingResultSchema>;

const gradingResponseSchema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question_number: { type: Type.INTEGER },
          topic_tag: { type: Type.STRING },
          max_mark: { type: Type.NUMBER },
          awarded_mark: { type: Type.NUMBER },
          is_correct: { type: Type.BOOLEAN },
          ai_comment: { type: Type.STRING },
          page_index: { type: Type.INTEGER },
          bounding_box: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            nullable: true,
          },
        },
        required: [
          "question_number",
          "topic_tag",
          "max_mark",
          "awarded_mark",
          "is_correct",
          "ai_comment",
          "page_index",
          "bounding_box",
        ],
      },
    },
    feedback_summary: { type: Type.STRING },
  },
  required: ["questions", "feedback_summary"],
};

export interface GradeSubmissionInput {
  /** صور إجابات الطالب بالترتيب (كل عنصر = صفحة). */
  studentPages: InlineFile[];
  /** نموذج الإجابة (صورة أو PDF) إن وُجد. */
  markScheme?: InlineFile | null;
  /**
   * نص ورقة الطالب المنقول مسبقًا (خطوة النقل المستقلة).
   * لو موجود، التصحيح بيحكم على النص ده بس ومن غير ما يشوف الصور.
   */
  studentPagesText?: string | null;
  /**
   * نص نموذج الإجابة المستخرج مرة واحدة لكل امتحان (كاش).
   * لو موجود، الورقة بتتصحح عليه من غير ما نقرا صورة النموذج تاني لكل طالب.
   */
  markSchemeText?: string | null;
  /** الـ rubric المهيكل إن وُجد. */
  rubric?: AiRubric | null;
  totalMarks: number;
  subject?: string;
  /** موديل محدّد للتصحيح (مقارنة موديلات أو تشخيص). لو مش موجود بنستخدم الموديل المضبوط. */
  model?: string;
}

/**
 * يصحح ورقة طالب مكتوبة بخط اليد ويعيد درجات كل سؤال مع إحداثيات العلامات.
 */
export async function gradeSubmission(
  input: GradeSubmissionInput
): Promise<GradingResult> {
  const ai = getClient();

  const instructions = [
    "أنت مصحح امتحانات خبير يعمل لدى مدرس مصري. صحح ورقة الطالب المكتوبة بخط اليد بدقة وعدالة.",
    input.subject ? `المادة: ${input.subject}.` : "",
    `المجموع الكلي للدرجات: ${input.totalMarks}.`,
    "القواعد:",
    "1) استخرج كل سؤال أجاب عنه الطالب بالترتيب، وحدد رقمه.",
    "2) قارن خطوات الحل بنموذج الإجابة؛ امنح درجات جزئية على الخطوات الصحيحة حتى لو النتيجة النهائية خاطئة.",
    "3) is_correct تساوي true فقط عند نيل الدرجة النهائية للسؤال.",
    "4) ai_comment: تعليق عربي قصير ومحدد (جملة أو جملتان) يوضح الخطأ أو سبب خصم الدرجة.",
    "5) topic_tag: اسم الدرس أو المهارة التي يقيسها السؤال بالعربية.",
    "6) page_index: رقم الصفحة (يبدأ من 0) التي يظهر فيها حل السؤال حسب ترتيب الصور المرفقة.",
    "7) bounding_box: [ymin, xmin, ymax, xmax] بقيم من 0 إلى 1000 تحيط بحل السؤال في الصفحة، أو null إن تعذر تحديده.",
    "8) لا تتجاوز awarded_mark قيمة max_mark، ولا تجعل مجموع max_mark يتجاوز المجموع الكلي.",
    "9) إن كان الخط غير مقروء في سؤال ما فامنح 0 واذكر ذلك في التعليق.",
    "10) feedback_summary: ملخص عربي من 2-3 جمل لأداء الطالب ونقاط قوته وضعفه. جمل عربية سليمة ومتصلة، ممنوع فاصلة قبل النعت أو قبل بقية الجملة: «استمر في هذا المستوى المتميز.» مش «استمر في هذا المستوى، المتميز.»",
    "14) رموز الفيزياء زي الكتاب المصري، في كل النماذج بنفس الشكل: ع للسرعة، ع0 للسرعة الابتدائية (صفر صغير تحت مش شرطة)، ج للعجلة، ن للزمن، ف للإزاحة. ممنوع v أو a أو d أو t أو s أو v_i أو v_f. وممنوع أي مسافة جوه الأقواس: «2(3)ف» مش «2 ( 3 ) d»، والضرب الضمني ملزوق: «2(3)ف» و«0.5ج ن²».",
    "15) أي سطر تاني في ترويسة الورقة الأصلية غير المدرسة والترم والصف والمادة والزمن والتاريخ، انقله بالحرف في extra_lines: زي «أجب عن جميع الأسئلة»، «مدرس المادة: ...»، «رقم الجلوس: ...»، «انتهت الأسئلة». ولو الورقة مفيهاش سطور زيادة سيب المصفوفة فاضية، وممنوع تألف سطر من عندك.",
    "16) كل نص بيطلع على الورق — نص السؤال والاختيارات والإجابة وخطوات الحل — بالعربية الفصحى المدرسية. ممنوع أي لهجة عامية مصرية (كام، إيه، ليه، مش، عشان، بتاع، خلّي) جوه السؤال نفسه. الفصحى إلزامية حتى لو نص الامتحان الأصلي فيه كلمة عامية: صلّحها للفصحى في النماذج.",
    "17) قبل أي درجة، قارن قيمة الطالب النهائية بقيمة نموذج الإجابة بالحرف: نفس الرقم، ونفس الإشارة (+ أو −)، ونفس الوحدة. واكتب المقارنة نفسها في بداية ai_comment بالشكل ده بالظبط: «مفتاح الإجابة: <قيمة النموذج> · إجابة الطالب: <قيمة الطالب>». لو السؤال مافيهوش قيمة رقمية، قارن المعنى واكتب «مفتاح الإجابة: ... · إجابة الطالب: ...» برضه.",
    "18) رقم صح بإشارة غلط = إجابة غلط. مثال: مفتاح الإجابة «−2 م/ث²» وإجابة الطالب «2 م/ث²» مش إجابة صحيحة، وتاخد درجات خطوات بس مش درجة الإجابة، وis_correct = false. وكذلك الوحدة الغلط (متر بدل م/ث، أو ث بدل م/ث²) = إجابة غلط. والرقم الصح من غير خطوات صحيحة = مش إجابة كاملة.",
    "19) ممنوع تعليق عام من غير مقارنة: «إجابة صحيحة» أو «حل ممتاز» لوحدهم مرفوضين. ai_comment لازم يبدأ بسطر المقارنة، وبعده سبب الدرجة في جملة قصيرة.",
    "20) إجابة الطالب الفاضية أو المشطوبة = 0 للسؤال، والمقارنة تتكتب «إجابة الطالب: فاضية»، والتعليق يقول إن السؤال متروك.",
    "21) توزيع درجات السؤال اللي نموذج إجابته فيه خطوات (قانون، تعويض، ناتج): درجة للقانون أو الصيغة المكتوبة، ودرجة للتعويض بالأرقام، والباقي للناتج النهائي بالإشارة والوحدة. إجابة نهائية بس من غير قانون ولا تعويض تاخد درجة الناتج النهائي بس — في سؤال من 3 درجات تبقى درجة واحدة، وفي سؤال من 4 درجات تبقى درجتين. وممنوع تمنح درجة قانون أو تعويض مش مكتوب في الورقة، حتى لو الناتج صح. آخر التعليق زوّد «· الخطوات: كاملة» أو «· الخطوات: ناقصة». كل درجة سؤال عدد صحيح: ممنوع أنصاف الدرجات أو كسورها، ولو التوزيع ماطلعش أعدادًا صحيحة امنح الخطوات درجات صحيحة والباقي كله للناتج النهائي.",
    "أعد الرد بصيغة JSON فقط وفق المخطط المحدد.",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: instructions }];

  if (input.rubric && input.rubric.questions.length > 0) {
    parts.push({
      text: `الـ rubric المعتمد من المدرس (JSON):\n${JSON.stringify(input.rubric)}`,
    });
  }

  if (input.markSchemeText && input.markSchemeText.trim().length > 0) {
    parts.push({
      text: `نموذج الإجابة المعتمد (منقول نصًا مرة واحدة، اعتمد عليه هو):\n${input.markSchemeText.trim()}`,
    });
  } else if (input.markScheme) {
    parts.push({ text: "نموذج الإجابة المعتمد:" });
    parts.push(filePart(input.markScheme));
  }

  const paperText = input.studentPagesText?.trim();
  if (paperText && paperText.length > 0) {
    parts.push({
      text: [
        `ورقة الطالب منقولة نصيًا (${input.studentPages.length} صفحة). اعتمد على النص ده هو:`,
        paperText,
        "قاعدة: النص اللي فوق هو الورقة. ممنوع تخمّن أو تفترض قراءة تانية، ولو جزء مكتوب [غير مقروء] فده مش مقروء فعلًا — قيّمه كده واكتبه في التعليق.",
      ].join("\n"),
    });
  } else {
    parts.push({
      text: `ورقة الطالب (${input.studentPages.length} صفحة بالترتيب، الأولى رقمها 0):`,
    });
    input.studentPages.forEach((page, index) => {
      parts.push({ text: `الصفحة ${index}:` });
      parts.push(filePart(page));
    });
  }

  const response = await generateContent(ai, {
    model: input.model?.trim() || "",
    contents: [{ role: "user", parts }],
    config: {
      responseMimeType: "application/json",
      responseSchema: gradingResponseSchema,
      temperature: 0.1,
    },
  }, undefined, { feature: "grading", validate: (text) => { parseJson(text, gradingResultSchema); } });

  const result = parseJson(response.text, gradingResultSchema);

  const maxPage = Math.max(0, input.studentPages.length - 1);
  // مطابقة حتمية: مجموع نهايات الأسئلة ما يتجاوزش الدرجة الكلية،
  // ودرجات الـ rubric المعتمد هي المرجع لو مجموعها يساوي الكلي.
  const questions = reconcileQuestionMarks(
    result.questions,
    input.totalMarks,
    input.rubric ?? null
  ).map((q) => ({
    ...q,
    page_index: Math.min(q.page_index ?? 0, maxPage),
  }));

  return { ...result, questions };
}

/* ------------------------------------------------------------------ */
/* نقل ورقة الطالب إلى نص (خطوة مستقلة قبل التصحيح)                       */
/* ------------------------------------------------------------------ */

const paperTranscriptionSchema = {
  type: Type.OBJECT,
  properties: {
    text: { type: Type.STRING },
    pages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          page_index: { type: Type.INTEGER },
          text: { type: Type.STRING },
        },
        required: ["page_index", "text"],
      },
    },
  },
  required: ["text", "pages"],
};

/**
 * ينقل صور ورقة الطالب إلى نص، أمينًا وحرفيًا، قبل أي تصحيح.
 *
 * القواعد اللي بتحل المشكلة اللي شفناها: الأقواس والإشارات السالبة والأرقام العشرية
 * والوحدات بتتنقل زي ما هي، وممنوع أي حل أو تصحيح أو تبسيط للحساب. لو جزء مش مقروء
 * بيتكتب [غير مقروء] بدل التخمين، فالمصحح يعرف إن ده مش مقروء مش إنه غلط.
 */
export async function transcribeStudentPaper(pages: InlineFile[]): Promise<{
  text: string;
  pages: Array<{ page_index: number; text: string }>;
  model_used: string;
}> {
  const ai = getClient();
  let answeredModel = "";

  const instructions = [
    "انقل ورقة إجابة الطالب المكتوبة بخط اليد إلى نص عربي، زي ما هي بالحرف. إنت ناسخ، مش مصحح.",
    "القواعد:",
    "1) ابدأ كل صفحة بسطر «الصفحة N:» ثم نصها بالترتيب من أول الورقة لآخرها.",
    "2) انقل الأرقام والرموز والوحدات كما هي: الكسور، والأسس، والوحدات (م/ث، م/ث²، متر، ثانية).",
    "3) الأقواس بتتنقل زي ما هي. «(0 − 10) ÷ 5» مش «0 − 10 ÷ 5»، والفرق بينهم هو اللي بيغلط الدرجة.",
    "4) الإشارة السالبة بتتنقل. لو الطالب كتب سالب، اكتب سالب قبل الرقم.",
    "5) ممنوع تحسب، أو تبسّط، أو تصحح، أو تكمّل خطوة ناقصة. انقل اللي مكتوب بس.",
    "6) أي جزء مش مقروء اكتبه [غير مقروء] بدل ما تخمّن. وممنوع تألف سؤال أو إجابة مش موجودة.",
    "7) العربي فصحى، وممنوع أي تعليق من عندك على الإجابة.",
    "أعد الرد بصيغة JSON فقط: {\"text\": \"النص كله\", \"pages\": [{\"page_index\": 0, \"text\": \"نص الصفحة\"}]}.",
  ].join("\n");

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: instructions },
  ];
  pages.forEach((page, index) => {
    parts.push({ text: `الصفحة ${index}:` });
    parts.push(filePart(page));
  });

  const response = await generateContent(
    ai,
    {
      model: "",
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: paperTranscriptionSchema,
        temperature: 0,
      },
    },
    (model) => {
      answeredModel = model;
    }
  , { feature: "transcription", validate: (text) => { JSON.parse(text); } });

  const parsed = parseJson(response.text, z.object({
    text: z.string().min(1),
    pages: z.array(z.object({ page_index: z.number().int(), text: z.string() })).default([]),
  }));
  return { text: parsed.text, pages: parsed.pages, model_used: answeredModel || getModel() };
}

/* ------------------------------------------------------------------ */
/* نقل نموذج الإجابة إلى نص (مرة واحدة لكل امتحان)                        */
/* ------------------------------------------------------------------ */

const markSchemeTextSchema = {
  type: Type.OBJECT,
  properties: {
    text: { type: Type.STRING },
  },
  required: ["text"],
};

/**
 * ينقل نموذج إجابة المدرس (صورة أو PDF) إلى نص عربي منظم.
 *
 * الغرض: النموذج بيتقرا مرة واحدة لكل امتحان، وكل أوراق المجموعة بتتصحح على النص
 * المستخرج، بدل ما صورة النموذج تتبعت للموديل مع كل ورقة طالب.
 * النقل أمين: مفيش حساب ولا تصحيح ولا شرح، مجرد تحويل الصورة لنص.
 */
export async function transcribeMarkScheme(input: {
  file: InlineFile;
  subject?: string;
}): Promise<{ text: string; model_used: string }> {
  const ai = getClient();
  let answeredModel = "";

  const instructions = [
    "انقل نموذج الإجابة المرفق إلى نص عربي منظم بالكامل، بنفس ترتيب الأسئلة وأرقامها.",
    input.subject ? `المادة: ${input.subject}.` : "",
    "القواعد:",
    "1) ابدأ كل سؤال بسطر «السؤال N (M درجة):» ثم نص السؤال كما هو.",
    "2) تحته «الإجابة:» ثم الإجابة النموذجية كاملة، وخطوات الحل لو موجودة.",
    "3) انقل كل الأرقام والوحدات والرموز كما هي بالحرف. ممنوع تحسب أو تصحح أو تكمّل أي قيمة.",
    "4) العربي فصحى مدرسية، وممنوع أي لهجة عامية.",
    "5) لو جزء مش واضح اكتب «غير مقروء» في مكانه بدل ما تخمّن.",
    "6) لو الورقة فيها ترويسة أو تعليمات للطلاب، انقلها في الآخر تحت «ترويسة».",
    "أعد الرد بصيغة JSON فقط: {\"text\": \"...\"}.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await generateContent(
    ai,
    {
      model: "",
      contents: [
        {
          role: "user",
          parts: [{ text: instructions }, filePart(input.file)],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: markSchemeTextSchema,
        temperature: 0,
      },
    },
    (model) => {
      answeredModel = model;
    }
  , { feature: "mark_scheme", validate: (text) => { JSON.parse(text); } });

  const parsed = parseJson(response.text, z.object({ text: z.string().min(1) }));
  return { text: parsed.text, model_used: answeredModel || getModel() };
}

/* ------------------------------------------------------------------ */
/* مولّد الامتحانات الموازية                                              */
/* ------------------------------------------------------------------ */

const examQuestionSchema = z.object({
  number: z.number().int(),
  text: z.string(),
  marks: z.number().min(0),
  answer: z.string(),
  solution_steps: z.string().default(""),
});

const examModelSchema = z.object({
  label: z.string(),
  questions: z.array(examQuestionSchema).min(1),
});

/**
 * ترويسة ورقة الامتحان كما هي في الأصل: اسم المدرسة، الفصل الدراسي، الصف، المادة، الزمن، التاريخ.
 * كل حقل نص حر، وفاضي لو الأصل مش كاتبه، عشان ما نخترعش بيانات على الورقة.
 */
/** قيم بيرجّعها الموديل لما الحقل مش موجود في الأصل: بتتخزّن فاضية بدل ما تطبع «غير محدد» على الورق. */
const HEADER_PLACEHOLDER_RE =
  /^(غير محدد|غير معروف|غير مذكور|غير متوفر|مش محدد|مش معروف|لا يوجد|لايوجد|مفيش|-|—|n\/a|unknown|null|none)$/i;

function cleanHeaderValue(value: string): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return HEADER_PLACEHOLDER_RE.test(trimmed) ? "" : trimmed;
}

const headerField = z.string().default("").transform(cleanHeaderValue);

const examHeaderSchema = z.object({
  school: headerField,
  term: headerField,
  class_name: headerField,
  subject: headerField,
  duration: headerField,
  date: headerField,
  /** أي سطور تانية في ترويسة الورقة الأصلية، بتتنقل بالحرف. */
  extra_lines: z
    .array(z.string())
    .default([])
    .transform((lines) => lines.map(cleanHeaderValue).filter(Boolean)),
});

const generatedExamsSchema = z.object({
  title: z.string().default(""),
  coverage_note: z.string().default(""),
  header: examHeaderSchema.prefault({}),
  models: z.array(examModelSchema).min(1),
});

export type GeneratedExams = z.output<typeof generatedExamsSchema>;

/**
 * سؤال راجع من الموديل: إما سليم، أو ناقص ومعه سبب النقص.
 * السؤال الناقص مش بيتشال: بيتحفظ «محتاج مراجعة» بنصه اللي اتقرأ، عشان المدرس
 * يصلّحه بدل ما يختفي من غير أثر.
 */
type RawExamQuestion = z.output<typeof examQuestionSchema> & { parse_error?: string };

/** يشيل سياج الكود اللي الموديل بيلفّ بيه الـJSON. */
function stripFences(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

/**
 * يقفل أقواس نص اتقطع في آخره. بيرجّع null لو القطع جوه نص مفتوح، لأن اللي
 * جواه نص مش سؤال كامل.
 */
function closeOpenBrackets(prefix: string): string | null {
  let inString = false;
  let escaped = false;
  const stack: string[] = [];
  for (const char of prefix) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{" || char === "[") stack.push(char);
    else if (char === "}" || char === "]") stack.pop();
  }
  if (inString) return null;
  let out = prefix;
  while (stack.length > 0) {
    const open = stack.pop();
    out += open === "{" ? "}" : "]";
  }
  return out;
}

/**
 * رد اتقطع في آخره (حد التوكنز أو انقطاع الشبكة): بنجرّب نرتّب اللي خلص.
 * بنقصّ لآخر فاصلة كاملة ونقفل الأقواس، فأسئلة النموذج اللي خلصت بتفضل
 * موجودة بدل ما الورقة كلها تسقط.
 */
function repairTruncatedJson(text: string): unknown | null {
  const cuts: number[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === ",") cuts.push(i);
  }
  for (let attempt = 0; attempt < Math.min(cuts.length, 400); attempt += 1) {
    const cut = cuts[cuts.length - 1 - attempt];
    const closed = closeOpenBrackets(text.slice(0, cut));
    if (!closed) continue;
    try {
      return JSON.parse(closed);
    } catch {
      // جرّب فاصلة أقدم.
    }
  }
  return null;
}

/** سبب مختصر بالعربي لسؤال ما عدّاش الصيغة. */
function questionParseNote(error: z.ZodError): string {
  const issues = error.issues.slice(0, 2).map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join(".") : "السؤال";
    return `${field}: ${issue.message}`;
  });
  return `سؤال رجع من الموديل بصيغة ناقصة (${issues.join("، ")}). اكتبه أو احذفه قبل الطباعة.`;
}

/** سؤال ناقص: بنحفظ اللي اتقرأ منه ونعلّمه للمراجعة بدل ما نرميه. */
function salvageExamQuestion(raw: unknown, fallbackNumber: number): RawExamQuestion {
  const source = (raw ?? {}) as Record<string, unknown>;
  const parsed = examQuestionSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  const text = typeof source.text === "string" ? source.text.trim() : "";
  return {
    number:
      typeof source.number === "number" && Number.isInteger(source.number)
        ? source.number
        : fallbackNumber,
    text: text || "سؤال لم يكتمل في رد الموديل.",
    marks: 0,
    answer: typeof source.answer === "string" ? source.answer : "",
    solution_steps: typeof source.solution_steps === "string" ? source.solution_steps : "",
    parse_error: questionParseNote(parsed.error),
  };
}

export interface ParsedExamResponse {
  value: {
    title: string;
    coverage_note: string;
    header: z.output<typeof examHeaderSchema>;
    models: Array<{ label: string; questions: RawExamQuestion[] }>;
  };
  /** عدد الأسئلة اللي رجعت ناقصة واتحفظت للمراجعة. */
  salvaged: number;
  /** الرد كان مقطوعًا في آخره. */
  truncated: boolean;
  /** نماذج رجعت من غير أي سؤال (اتقطع الرد قبلها) واتشالت من النتيجة. */
  empty_models: number;
}

/**
 * يقرأ رد مولّد الامتحانات سؤالًا بسؤال.
 *
 * السبب: التحقق كان على الرد كله مرة واحدة، فسؤال واحد ناقص (marks نص، أو
 * number بالحروف) كان بيسقّط النماذج التلاتة كلها برسالة «الرد لا يطابق
 * الصيغة». دلوقتي الغلاف بيتحقق مرة، وكل سؤال بيتحقق لوحده: السليم بيمشي،
 * والناقص بيتحفظ «محتاج مراجعة» بنصه وسببه. ولو الرد اتقطع في آخره، بنرتّب
 * الأسئلة اللي خلصت بدل ما نسقط الورقة.
 */
function parseExamResponse(text: string | undefined): ParsedExamResponse {
  if (!text) throw new Error("الخدمة مرجّعتش رد. جرّب تاني.");
  const cleaned = stripFences(text);
  let raw: unknown;
  let truncated = false;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    raw = repairTruncatedJson(cleaned);
    if (raw === null) throw new Error("رد الذكاء الاصطناعي ليس JSON صالحًا.");
    truncated = true;
  }

  const envelope = raw as Record<string, unknown> | null;
  if (
    !envelope ||
    typeof envelope !== "object" ||
    !Array.isArray(envelope.models) ||
    envelope.models.length === 0
  ) {
    throw new Error("رد الذكاء الاصطناعي لا يطابق الصيغة المطلوبة.");
  }

  const header = examHeaderSchema.safeParse(envelope.header ?? {});
  let salvaged = 0;
  const models = envelope.models.map((entry, modelIndex) => {
    const model = (entry ?? {}) as Record<string, unknown>;
    const label =
      typeof model.label === "string" && model.label.trim().length > 0
        ? model.label
        : (["أ", "ب", "ج", "د", "هـ"][modelIndex] ?? `نموذج ${modelIndex + 1}`);
    const list = Array.isArray(model.questions) ? model.questions : [];
    const questions = list.map((question, questionIndex) => {
      const ok = examQuestionSchema.safeParse(question);
      if (ok.success) return ok.data;
      salvaged += 1;
      const before = (question ?? {}) as { number?: unknown };
      const fallback =
        typeof before.number === "number" ? before.number : questionIndex + 1;
      return salvageExamQuestion(question, fallback);
    });
    return { label, questions };
  });

  // ولا سؤال في أي نموذج: مفيش حاجة تتسلّم للمدرس، فده فشل حقيقي.
  if (models.every((model) => model.questions.length === 0)) {
    throw new Error("رد الذكاء الاصطناعي لا يطابق الصيغة المطلوبة.");
  }

  // نموذج من غير ولا سؤال (رد اتقطع قبل ما يبدأ) مش بنسلّمه فاضي.
  const filled = models.filter((model) => model.questions.length > 0);
  const emptyModels = models.length - filled.length;

  return {
    value: {
      title: typeof envelope.title === "string" ? envelope.title : "",
      coverage_note: typeof envelope.coverage_note === "string" ? envelope.coverage_note : "",
      header: header.success ? header.data : examHeaderSchema.parse({}),
      models: filled,
    },
    salvaged,
    truncated,
    empty_models: emptyModels,
  };
}

const examResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    coverage_note: { type: Type.STRING },
    header: {
      type: Type.OBJECT,
      properties: {
        school: { type: Type.STRING },
        term: { type: Type.STRING },
        class_name: { type: Type.STRING },
        subject: { type: Type.STRING },
        duration: { type: Type.STRING },
        date: { type: Type.STRING },
        extra_lines: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        "school",
        "term",
        "class_name",
        "subject",
        "duration",
        "date",
        "extra_lines",
      ],
    },
    models: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                text: { type: Type.STRING },
                marks: { type: Type.NUMBER },
                answer: { type: Type.STRING },
                solution_steps: { type: Type.STRING },
              },
              required: ["number", "text", "marks", "answer", "solution_steps"],
            },
          },
        },
        required: ["label", "questions"],
      },
    },
  },
  required: ["title", "coverage_note", "header", "models"],
};

export interface GenerateExamInput {
  sourceText?: string;
  sourceFile?: InlineFile | null;
  subject?: string;
  modelsCount?: number;
  /** لتجربة مقارنة الموديلات فقط: يثبّت الموديل بدل سلسلة البدائل. */
  modelOverride?: string;
  /** مرجع الأسلوب من الكتب الخارجية: مستوى وصعوبة وصياغة، لا أسئلة تُنقل. */
  styleGuide?: string | null;
  /** يرجع استهلاك التوكنز للطلب الواحد (لحساب التكلفة في المقارنة). */
  onUsage?: (usage: { prompt: number; output: number; total: number }) => void;
}

/**
 * يسجّل حكم كل سؤال اتولّد في exam_check_log.
 *
 * مش تجميعة: التجميعة بتقول «١٢ من ٢٧ مش متحققين» ومش بتقول أنهي ١٢. الصف
 * لكل سؤال هو اللي بيخلي العدد قابل للقياس وللإصلاح.
 */
async function logExamCheck(
  result: GeneratedExamsResult,
  modelUsed: string
): Promise<void> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/server");
    const admin = createAdminClient();
    const rows = result.models.flatMap((model) =>
      model.questions.map((question) => ({
        feature: "exam_generation",
        model_used: modelUsed,
        model_label: model.label,
        question_number: question.number,
        verdict: question.check_status,
        // الأثر أولًا: «اتطبع بقاعدة كلمة الاتجاه · سطر عربي · مفيش فاحص
        // مستقل» هو اللي بيرجّعك للصف لما حد يشتكي من سؤال مطبوع.
        note: (question.verification_note ?? question.check_note ?? "").slice(0, 500),
      }))
    );
    if (rows.length === 0) return;
    const { error } = await (admin.from("exam_check_log") as any).insert(rows);
    if (error) console.warn(`[exam-check-log] insert failed: ${error.code ?? ""} ${error.message}`);
  } catch (error) {
    console.warn(`[exam-check-log] skipped: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * يولّد نماذج امتحانية موازية (أ، ب، ج) بأرقام وصياغة مختلفة مع نماذج الإجابة.
 */
export async function generateParallelExams(
  input: GenerateExamInput
): Promise<GeneratedExamsResult> {
  if (!input.sourceText?.trim() && !input.sourceFile) {
    throw new Error("لازم تكتب نص الامتحان أو ترفع صورته.");
  }

  const ai = getClient();
  const count = input.modelsCount ?? 3;
  const labels = ["أ", "ب", "ج", "د", "هـ"].slice(0, count);

  const instructions = [
    input.subject ? `المادة: ${input.subject}.` : "",
    `من الامتحان المرفق ولّد ${count} نماذج موازية بعناوين: ${labels.join("، ")}.`,
    "القواعد:",
    "1) حافظ على نفس عدد الأسئلة ونفس مستوى الصعوبة ونفس الدرس المقاس والتوزيع الدرجات لكل سؤال.",
    "2) كل نموذج لازم يغيّر الأرقام والمعطيات والصياغة عن النموذج اللي قبله وعن الامتحان الأصلي. أي رقم أو معطى متكرر حرفيًا بين نموذجين مرفوض، حتى لو الإجابة النهائية مختلفة. المعطى الواحد يتغيّر في كل نموذج، ويبقى مستوى الصعوبة زي ما هو.",
    "3) اكتب لكل سؤال الإجابة النهائية وخطوات الحل المختصرة بدقة وتحقق منها حسابيًا.",
    "4) نص السؤال جملة عربية واحدة كاملة ومفهومة لوحدها، من غير أي كلمة ناقصة. الشرط يتقال مرة واحدة بس: ممنوع نفس المعطى مرتين بصيغتين، وممنوع حشو أو وصف زايد. مثال غلط: «لمدة ثوانٍ معدودة قدرها 2 ثانية» — الصح: «لمدة 2 ثانية».",
    "5) قبل ما ترجّع النتيجة، راجع نص كل سؤال لوحده واسأل نفسك: الجملة كاملة؟ فيه كلمة أو شرط ناقص؟ فيه تكرار أو حشو؟ الإملاء والهمزات صح؟ (كلمة زي «إزاعة» بدل «إزاحة» مرفوضة، وراجع الهمزات في كل كلمة). والتنوين لازم يظهر صح في النص النهائي حتى لو الاستخراج من صورة أو PDF سقّطه: «ثوانٍ» مش «ثوان»، و«مترًا» مش «مترا». لو فيه أي واحدة، أعد كتابة السؤال كامل قبل الإرجاع. وبعد كده قارن النماذج ببعضها: كل نموذج بنفس أسئلة الأصل ونفس ترتيبها، وكل سؤال بيطلب نفس اللي الأصل بيطلبه، والأرقام مختلفة بين النماذج التلاتة.",
    "6) استخدم مصطلحات المنهج المصري زي «عجلة» و«إزاحة» و«سرعة نهائية»، والرموز العلمية بصيغة نصية مقروءة.",
    "7) في خطوات الحل: كل خطوة في سطر لوحدها، والمعادلة تكون في سطر مستقل من غير كلام عربي حوالينها في نفس السطر. ولو رمز لاتيني جوه جملة عربية، سيبه بين مسافتين ومتلزقوش في حروف عربية.",
    "8) أي متطلب مكتوب صريح في نص الامتحان (زي «بيّن الفرق بين كذا وكذا») لازم يتحول لسؤال، أو يبقى جزء واضح من سؤال. لو عدد الأسئلة محدود، الأولوية للمتطلبات المكتوبة صريح قبل أي سؤال من عندك. ولو حاجة منهم ما اتغطتش فعلًا، اكتبها في حقل coverage_note جملة واحدة قصيرة تقول إيه اللي ما اتغطاش وليه. لو غطّيت كل حاجة، سيب coverage_note فاضيًا.",
    "9) عنوان الورقة: اسم المادة اللي في نص الامتحان، وبعده موضوع النص نفسه، بالشكل ده: «فيزياء - الحركة في خط مستقيم». المادة من النص، والمادة المكتوبة في التعليمات احتياطي فقط لو النص مش مسمّي مادة. والموضوع لازم يكون من النص، ممنوع تخترع موضوع مش موجود فيه، وممنوع تسيب العنوان اسم مادة لوحده.",
    "10) الأس يتكتب بالشكل المطبوع المرتفع مش بعلامة ^: م²، ن²، v²، 10³. لو الأس مالوش شكل مرتفع، سيبه بالعلامة ^ وسيبه للعرض.",
    "11) كل سؤال لازم ينتهي بطلب مباشر للطالب، إما فعل أمر (احسب، أوجد، استنتج، قارن، اذكر، بيّن) أو استفهام (فما هي، كم، ما مقدار). وممنوع تحويل المطلوب لحسابه إلى جملة غرض متعلقة بالجسم المتحرك: «لاحتساب سرعته» و«بغرض حساب» و«لكي نحسب» مرفوضة. الصح: «... لمدة 3 ثوانٍ. فما هي السرعة النهائية والإزاحة المقطوعة؟»",
    "12) حافظ على أسئلة الامتحان الأصلي زي ما هي: نفس الأسئلة، ونفس ترتيبها، ونفس عددها، ونفس درجاتها. اللي يتغيّر هو الأرقام والصياغة بس. التنويع مكانه بين النماذج التلاتة (أ، ب، ج) مش جوه النموذج الواحد. ولو سؤال في الأصل بيطلب حاجتين (مثلًا السرعة النهائية والإزاحة)، كل نموذج لازم يطلب الحاجتين مع بعض: ممنوع تقسيم سؤال واحد لسؤالين، وممنوع إسقاط جزء من المطلوب، وممنوع تحويل سؤال لمهارة تانية.",
    "13) ترويسة الورقة: انقل بيانات ترويسة الامتحان الأصلي زي ما هي بالحرف من غير أي تعديل ولا إضافة ولا اختصار: اسم المدرسة، الفصل الدراسي/العام الدراسي، الصف (زي «الصف الأول الثانوي»)، المادة، الزمن (زي «45 دقيقة»)، التاريخ. سطر المدرسة يتكتب كامل زي ما هو في الورقة، ولو فيه إدارة أو مديرية أو أي جزء بعده سِيبه، وممنوع تحذفه أو تختصره. لو حقل مش مكتوب في الأصل سيب قيمته نص فاضي، وممنوع تخترع مدرسة أو فصل دراسي أو صف أو زمن أو تاريخ مش موجود في النص. لو المادة مكتوبة في الترويسة اكتبها في subject زي ما هي، والزمن زي ما هو بوحدته.",
    "14) رموز الفيزياء زي الكتاب المصري، في كل النماذج بنفس الشكل: ع للسرعة، ع0 للسرعة الابتدائية (صفر صغير تحت مش شرطة)، ج للعجلة، ن للزمن، ف للإزاحة. ممنوع v أو a أو d أو t أو s أو v_i أو v_f. وممنوع أي مسافة جوه الأقواس: «2(3)ف» مش «2 ( 3 ) d»، والضرب الضمني ملزوق: «2(3)ف» و«0.5ج ن²».",
    "15) أي سطر تاني في ترويسة الورقة الأصلية غير المدرسة والترم والصف والمادة والزمن والتاريخ، انقله بالحرف في extra_lines: زي «أجب عن جميع الأسئلة»، «مدرس المادة: ...»، «رقم الجلوس: ...»، «انتهت الأسئلة». ولو الورقة مفيهاش سطور زيادة سيب المصفوفة فاضية، وممنوع تألف سطر من عندك.",
    "أعد الرد بصيغة JSON فقط وفق المخطط المحدد.",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: instructions }];

  if (input.styleGuide) {
    parts.push({ text: input.styleGuide });
  }
  if (input.sourceText?.trim()) {
    parts.push({ text: `نص الامتحان:\n${input.sourceText.trim()}` });
  }
  if (input.sourceFile) {
    parts.push({ text: "الامتحان المرفق:" });
    parts.push(filePart(input.sourceFile));
  }

  const startedAt = Date.now();

  let answeredModel = "";
  const response = await generateContent(
    ai,
    {
      model: input.modelOverride ?? "",
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: modulePrompt("A"),
        responseMimeType: "application/json",
        responseSchema: examResponseSchema,
        temperature: 0.7,
      },
    },
    (model) => {
      answeredModel = model;
    }
  , { feature: "exam_generation", validate: (text) => { parseExamResponse(text); } });

  input.onUsage?.({
    prompt: response.usageMetadata?.promptTokenCount ?? 0,
    output: response.usageMetadata?.candidatesTokenCount ?? 0,
    total: response.usageMetadata?.totalTokenCount ?? 0,
  });

  const parsedResponse = parseExamResponse(response.text);
  const parsed = parsedResponse.value;
  // ملاحظة المدرس عن الأسئلة الناقصة: تفضل في تغطية الورقة بدل ما تختفي.
  const salvageNote = [
    parsedResponse.salvaged > 0
      ? `رجعت ${parsedResponse.salvaged} سؤالًا بصيغة ناقصة واتحطت «محتاج مراجعة» بدل ما تسقط الورقة${parsedResponse.truncated ? " (رد الموديل كان مقطوعًا)" : ""}.`
      : "",
    parsedResponse.empty_models > 0
      ? `رد الموديل اتقطع قبل ${parsedResponse.empty_models} نموذج، فاتسلّم ${parsedResponse.value.models.length} نموذج بدل ${parsedResponse.value.models.length + parsedResponse.empty_models}. جرّب تاني لو محتاج النموذج الناقص.`
      : "",
  ].filter(Boolean).join(" ");
  const parsedWithSalvage = {
    ...parsed,
    coverage_note: [parsed.coverage_note, salvageNote].filter(Boolean).join(" "),
  };

  // بوابة الترويسة: أي اسم مدرسة أو تاريخ أو صف مش موجود في النص الأصلي بيتشال.
  // لو المصدر صورة من غير نص مستخرج، مفيش حاجة نقارن بيها: البوابة بتقف
  // بدل ما تفضّي ترويسة صحيحة. (الامتحان النصي هو اللي بيتحرس.)
  const canGate = Boolean(input.sourceText?.trim());
  const { header: gatedHeader, gate } = canGate
    ? gateExamHeader(parsedWithSalvage.header, input.sourceText)
    : { header: parsedWithSalvage.header, gate: { removed: [], removedLines: [] } };
  const gateNote = headerGateNote(gate);
  const parsedWithGate = {
    ...parsedWithSalvage,
    header: gatedHeader,
    coverage_note: [parsed.coverage_note, gateNote].filter(Boolean).join(" "),
  };

  const verified = await verifyGeneratedExams(parsedWithGate, {
    sourceText: input.sourceText,
    sourceFile: input.sourceFile,
    subject: input.subject,
    startedAt,
  });

  // سجل الحكم: صف لكل سؤال، عشان نعرف بعد كده كام سؤال طبع من غير حكم.
  // best-effort: لو الجدول لسه مش موجود (الترحيل ما اتطبقش) التوليد بيكمل
  // زي ما هو - السجل ما ينفعش يوقف ورق المدرس.
  await logExamCheck(verified, answeredModel || getModel());

  return { ...verified, model_used: answeredModel || getModel() };
}

/* ------------------------------------------------------------------ */
/* الفحص الحسابي وإعادة التوليد                                          */
/* ------------------------------------------------------------------ */

export type ExamQuestionResult = z.output<typeof examQuestionSchema> & {
  /** verified = فاحص تاني حلّ السؤال لوحده وطابق الإجابة المطبوعة. */
  check_status: "ok" | "verified" | "unchecked" | "needs_review" | "conceptual";
  check_note: string;
  /**
   * أثر: السؤال عدّى بأي مسار بالظبط. لما حد يشتكي من سؤال مطبوع، ده اللي
   * بيرجّعك للصف: «اتطبع بقاعدة كلمة الاتجاه · سطر عربي · مفيش فاحص مستقل».
   * مالوش علاقة بنص بيظهر للمدرس.
   */
  verification_note?: string;
  /** اتشالت منه إشارة شكل واتعاد صياغته، أو اتوقف عشان الشكل مش موجود. */
  figure_note?: string;
};

export interface ExamCheckStats {
  checked: number;
  verified: number;
  passed: number;
  regenerated: number;
  filtered: number;
  unchecked: number;
  conceptual: number;
}

export interface GeneratedExamsResult {
  /** الموديل اللي رد فعلًا (ممكن يكون بديل لو الأساسي وقع). */
  model_used?: string;
  title: string;
  coverage_note: string;
  header: z.output<typeof examHeaderSchema>;
  models: Array<{ label: string; questions: ExamQuestionResult[] }>;
  check_stats: ExamCheckStats;
}

function normalizeQuestion<T extends z.output<typeof examQuestionSchema>>(question: T): T {
  return {
    ...question,
    text: normalizeExamNotation(question.text),
    answer: normalizeExamNotation(question.answer),
    solution_steps: normalizeExamNotation(question.solution_steps),
  };
}

const singleQuestionResponseSchema = {
  type: Type.OBJECT,
  properties: examResponseSchema.properties.models.items.properties.questions.items.properties,
  required: ["number", "text", "marks", "answer", "solution_steps"],
};

/**
 * يطلب من الموديل يعيد كتابة سؤال واحد بالذات بعد ما الفحص الحسابي لقى تناقض،
 * بنفس المعطيات والدرجة، مع تصليح الحساب. بيتنادى من طلب منفصل عن التوليد
 * عشان طلب التوليد الأساسي ما يطولش ويقع على حد وقت الدالة.
 */
export async function regenerateQuestion(args: {
  sourceText?: string;
  sourceFile?: InlineFile | null;
  subject?: string;
  label: string;
  question: z.output<typeof examQuestionSchema>;
  problem: string;
}): Promise<z.output<typeof examQuestionSchema> | null> {
  const ai = getClient();

  const instructions = [
    "أنت خبير في إعداد الامتحانات للمدرسين في مصر.",
    args.subject ? `المادة: ${args.subject}.` : "",
    `السؤال ده من النموذج (${args.label}) طلع فيه خطأ حسابي، وأنا محتاج نسخة مصححة منه.`,
    `الخطأ: ${args.problem}.`,
    "القواعد:",
    "1) حافظ على نفس فكرة السؤال ونفس المطلوب ونفس الدرجة ونفس مستوى الصعوبة. غيّر الأرقام لو محتاج، بس خلي الحساب مظبوط 100%.",
    "2) راجع كل خطوة حسابية بنفسك قبل ما ترجع، وتأكد إن ناتج الخطوة الأخيرة هو نفسه اللي مكتوب في الإجابة.",
    "3) رموز الفيزياء زي الكتاب المصري: ع للسرعة، ع0 للسرعة الابتدائية، ج للعجلة، ن للزمن، ف للإزاحة. ممنوع v أو a أو d أو t.",
    "4) ممنوع مسافات جوه الأقواس، والضرب الضمني ملزوق: «2(3)ف».",
    "5) نص السؤال جملة عربية كاملة من غير تكرار ولا حشو، والتنوين يظهر صح.",
    "6) كل خطوة حسابية في سطر لوحدها، وممنوع تجمع أكتر من معادلة في سطر واحد.",
    "أعد الرد بصيغة JSON فقط للسؤال الواحد.",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [
    { text: instructions },
    {
      text: `السؤال الحالي:\n${args.question.text}\n\nالإجابة الحالية: ${args.question.answer}\n\nخطوات الحل الحالية:\n${args.question.solution_steps}`,
    },
  ];

  if (args.sourceText?.trim()) {
    parts.push({ text: `نص الامتحان الأصلي:\n${args.sourceText.trim()}` });
  }
  if (args.sourceFile) {
    parts.push({ text: "الامتحان المرفق:" });
    parts.push(filePart(args.sourceFile));
  }

  try {
    const response = await generateContent(ai, {
      model: "",
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: singleQuestionResponseSchema,
        temperature: 0.4,
      },
    }, undefined, { feature: "question_repair", validate: (text) => { parseJson(text, examQuestionSchema); } });

    const repaired = parseJson(response.text, examQuestionSchema);
    return normalizeQuestion(repaired);
  } catch {
    return null;
  }
}

/**
 * يفحص كل سؤال في كل نموذج حسابيًا، ويعيد توليد اللي فيه تناقض، واللي يفضل غلط
 * بيتعلّم «محتاج مراجعة» عشان ما يتطبعش على ورق الطلبة.
 */
async function verifyGeneratedExams(
  exams: {
    title: string;
    coverage_note: string;
    header: z.output<typeof examHeaderSchema>;
    models: Array<{ label: string; questions: RawExamQuestion[] }>;
  },
  context: {
    sourceText?: string;
    sourceFile?: InlineFile | null;
    subject?: string;
    startedAt: number;
  }
): Promise<GeneratedExamsResult> {
  const stats: ExamCheckStats = {
    checked: 0,
    verified: 0,
    passed: 0,
    regenerated: 0,
    filtered: 0,
    unchecked: 0,
    conceptual: 0,
  };

  const models: GeneratedExamsResult["models"] = [];

  for (const model of exams.models) {
    const questions: ExamQuestionResult[] = [];

    for (const raw of model.questions) {
      let question = normalizeQuestion(raw);

      // سؤال ما عدّاش الصيغة أصلًا: بيتسجل للمراجعة بسببه، ومش بيتطبع.
      // التوقف هنا مقصود: الفحوص اللي تحت بتفترض سؤالًا كاملًا.
      if (raw.parse_error) {
        stats.checked += 1;
        stats.filtered += 1;
        questions.push({
          ...question,
          check_status: "needs_review",
          check_note: raw.parse_error,
        });
        continue;
      }

      // بوابة الشكل قبل أي فحص: سؤال بيشاور على شكل مش موجود ما يتطبعش.
      const gate = gateFigureReference(question.text);
      if (gate.hasReference && !gate.safe) {
        stats.checked += 1;
        stats.filtered += 1;
        questions.push({
          ...question,
          check_status: "needs_review",
          check_note: gate.reason,
          figure_note: gate.reason,
        });
        continue;
      }
      const figureNote = gate.hasReference && gate.safe ? gate.reason : "";
      if (figureNote) {
        question = { ...question, text: gate.text };
      }

      // كلام السؤال نفسه: «المقاومة الأوروبية» و«التبار» و«ترددده» بتوقف
      // السؤال قبل الطباعة، لأن المدرس بيشوفها قبل أي رقم.
      const textProblems = findQuestionTextProblems(question);
      if (textProblems.length > 0) {
        stats.checked += 1;
        stats.filtered += 1;
        questions.push({
          ...question,
          check_status: "needs_review",
          check_note: textProblemNote(textProblems),
          ...(figureNote ? { figure_note: figureNote } : {}),
        });
        continue;
      }

      // نص شرعي في السؤال: بيتقارن بنص معتمد حرف بحرف، والحديث بيتوقف دايمًا.
      // المدونة مش موصولة لسه، فالبوابة بتوقف أي اقتباس قرآني بدل ما تفترض إنه صح:
      // بوابة مش قادرة تشتغل لازم توقف الصف، مش تعدّيه.
      const scripture = checkScripture(
        question.text ?? "",
        question.answer ?? "",
        loadQuranCorpus()
      );
      if (!scripture.publishable) {
        stats.checked += 1;
        stats.filtered += 1;
        questions.push({
          ...question,
          check_status: "needs_review",
          check_note: scripture.note,
          ...(figureNote ? { figure_note: figureNote } : {}),
        });
        continue;
      }

      let check = checkQuestion(question);
      stats.checked += 1;

      const status: CheckStatus =
        check.status === "mismatch"
          ? "mismatch"
          : check.status === "unchecked"
            ? "unchecked"
            : check.status === "conceptual"
              ? "conceptual"
              : "ok";

      // سؤال الشرح مفيهوش أرقام تتفحص، فبيتعدّ لوحده ومش «عدّى».
      if (status === "mismatch") stats.filtered += 1;
      else if (status === "unchecked") stats.unchecked += 1;
      else if (status === "conceptual") stats.conceptual += 1;
      else stats.passed += 1;

      // «الفاحص مش فاهم وحدات السؤال» حاجة تانية خالص عن «أرقام السؤال مش
      // متطابقة». المدرس لازم يفرّق، وإلا هيفتكر أسئلته هي الغلط.
      const note =
        status === "mismatch"
          ? check.note
          : status === "unchecked"
            ? "الفاحص مش فاهم وحدات السؤال، فمقدرناش نتحقق من الحساب."
            : "";

      questions.push({
        ...question,
        check_status: status === "mismatch" ? "needs_review" : status,
        check_note: note,
        ...(status === "ok" && check.trace ? { verification_note: check.trace } : {}),
        ...(figureNote ? { figure_note: figureNote } : {}),
      });
    }

    // الفحص المستقل: الأسئلة اللي الفحص الحسابي ما بيمسهاش (شرح، أو مفيش
    // أرقام) بتتحل بواسطة موديل تاني، والحكم بيتحسب في الكود مش بكلامه.
    // لو الفاحص نفسه وقع، السؤال بيفضل «من غير فحص» — مش بيتحول لثقة.
    const conceptualIndexes = questions
      .map((question, index) => (question.check_status === "conceptual" ? index : -1))
      .filter((index) => index >= 0);

    if (conceptualIndexes.length > 0) {
      const verdicts = await verifyQuestionsSemantically(
        conceptualIndexes.map((index) => ({
          text: questions[index].text,
          answer: questions[index].answer,
        })),
        { subject: context.subject, concurrency: 4 }
      );

      conceptualIndexes.forEach((index, position) => {
        const verdict = verdicts[position];
        if (!verdict) return;
        if (verdict.verdict === "agree") {
          questions[index] = {
            ...questions[index],
            check_status: "verified",
            check_note: verdict.note,
          };
          // السؤال خرج من «من غير فحص» ودخل «متحقق»: العدّادين بيتحركوا مع
          // بعض، وإلا السطر بيقول 30 سؤال و59 حكم على نفس الورقة.
          stats.conceptual -= 1;
          stats.verified += 1;
        } else if (verdict.verdict === "disagree") {
          questions[index] = {
            ...questions[index],
            check_status: "needs_review",
            check_note: verdict.note || "الفحص المستقل طلع إجابة مختلفة عن المطبوعة.",
          };
          stats.conceptual -= 1;
          stats.filtered += 1;
        } else if (verdict.verdict === "no_verdict") {
          // الفاحص ما ردش. «مفيش حكم» مش «مفهومي»: السؤال ما يتطبعش.
          // قبل كده كان بيفضل conceptual، وconceptual بيتطبع - يعني يوم زحمة
          // كان بيبقى يوم أسئلة غير متحققة على ورق الطلبة.
          questions[index] = {
            ...questions[index],
            check_status: "needs_review",
            check_note: verdict.note || "الفحص المستقل ما اشتغلش دلوقتي، فالسؤال مش متطبع. جرّب تاني.",
          };
          stats.conceptual -= 1;
          stats.filtered += 1;
        }
      });
    }

    models.push({ label: model.label, questions });
  }

  return {
    title: exams.title,
    coverage_note: exams.coverage_note,
    header: exams.header,
    models,
    check_stats: stats,
  };
}

/* ------------------------------------------------------------------ */
/* استخراج الـ rubric من نموذج الإجابة                                    */
/* ------------------------------------------------------------------ */

const rubricSchema = z.object({
  questions: z.array(
    z.object({
      question_number: z.number().int(),
      topic_tag: z.string().default(""),
      max_mark: z.number().min(0),
      model_answer: z.string(),
      marking_notes: z.string().optional(),
    })
  ),
});

const rubricResponseSchema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question_number: { type: Type.INTEGER },
          topic_tag: { type: Type.STRING },
          max_mark: { type: Type.NUMBER },
          model_answer: { type: Type.STRING },
          marking_notes: { type: Type.STRING },
        },
        required: ["question_number", "topic_tag", "max_mark", "model_answer"],
      },
    },
  },
  required: ["questions"],
};

/**
 * يحوّل ملف نموذج الإجابة (صورة/PDF) إلى rubric مهيكل يُخزَّن في assessments.ai_rubric.
 */
export async function extractRubric(
  markScheme: InlineFile,
  totalMarks: number
): Promise<AiRubric> {
  const ai = getClient();

  const response = await generateContent(ai, {
    model: "",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "استخرج من نموذج الإجابة المرفق قائمة الأسئلة بالترتيب.",
              `المجموع الكلي للدرجات: ${totalMarks}.`,
              "لكل سؤال: رقمه، اسم الدرس/المهارة بالعربية، الدرجة الكاملة، الإجابة النموذجية بخطوات الحل، وملاحظات توزيع الدرجات الجزئية إن وُجدت.",
              "أعد الرد بصيغة JSON فقط وفق المخطط المحدد.",
            ].join("\n"),
          },
          filePart(markScheme),
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: rubricResponseSchema,
      temperature: 0.1,
    },
  }, undefined, { feature: "rubric", validate: (text) => { parseJson(text, rubricSchema); } });

  return parseJson(response.text, rubricSchema);
}

/* ------------------------------------------------------------------ */
/* توليد أسئلة الكويز                                                    */
/* ------------------------------------------------------------------ */

/**
 * صيغة السؤال: اختيار من متعدد، أو إجابة مكتوبة يقيسها نموذج إجابة بنقاط.
 * من 2026/2027 نصف ورقة الثانوية مقالي، فالصيغة ليست تفصيلة عرض.
 */
export const QUESTION_FORMATS = ["mcq", "short_answer", "long_answer", "essay"] as const;
export type QuestionFormat = (typeof QUESTION_FORMATS)[number];

const quizQuestionSchema = z
  .object({
    format: z.enum(QUESTION_FORMATS).default("mcq"),
    question: z.string().min(3),
    options: z.array(z.string().min(1)).default([]),
    correct_index: z.number().int().min(0).max(3).nullable().default(null),
    explanation: z.string().default(""),
    model_answer: z.string().default(""),
    scoring_points: z.array(z.string().min(1)).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.format === "mcq") {
      if (value.options.length !== 4) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "سؤال الاختيار يحتاج 4 خيارات." });
      }
      if (value.correct_index === null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "سؤال الاختيار يحتاج إجابة صحيحة." });
      }
    } else if (!value.model_answer.trim() || value.scoring_points.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "السؤال المكتوب يحتاج نموذج إجابة ونقاط تصحيح." });
    }
  });

const quizResponseSchema = z.object({
  questions: z.array(quizQuestionSchema).min(1),
});

export type GeneratedQuizQuestions = z.output<typeof quizResponseSchema>;

const quizJsonSchema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          format: { type: Type.STRING, enum: [...QUESTION_FORMATS] },
          question: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correct_index: { type: Type.INTEGER, nullable: true },
          explanation: { type: Type.STRING },
          model_answer: { type: Type.STRING },
          scoring_points: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["format", "question", "options", "correct_index", "explanation", "model_answer", "scoring_points"],
      },
    },
  },
  required: ["questions"],
};

export interface GenerateQuizInput {
  subject: string;
  topic?: string | null;
  difficulty: DifficultyBand;
  questionCount: number;
  languageName: string;
  age: number;
  /** الصيغ المطلوبة؛ الافتراضي اختيار من متعدد فقط. */
  formats?: QuestionFormat[];
  /** نص مادة الطالب: لو موجود، الأسئلة تُبنى منه وتقتبس منه لا من ذاكرة النموذج. */
  sourceText?: string | null;
  /** مرجع الأسلوب من الكتب الخارجية: مستوى وصعوبة وصياغة، لا أسئلة تُنقل. */
  styleGuide?: string | null;
}

/**
 * يولّد أسئلة اختيار من متعدد لنفس مفتاح GEMINI_API_KEY الذي يستخدمه التصحيح،
 * بدلًا من الاعتماد على مزوّد آخر غير مضبوط في هذا المشروع.
 */
export async function generateQuizQuestions(
  input: GenerateQuizInput
): Promise<GeneratedQuizQuestions> {
  const ai = getClient();
  const formats = input.formats && input.formats.length > 0 ? input.formats : (["mcq"] as QuestionFormat[]);
  const formatsText = formats
    .map((f) =>
      f === "mcq"
        ? "اختيار من متعدد (mcq)"
        : f === "short_answer"
          ? "إجابة قصيرة مكتوبة (short_answer)"
          : f === "long_answer"
            ? "إجابة طويلة مكتوبة (long_answer)"
            : "مقالي (essay)"
    )
    .join("، ");
  // معيار الصعوبة الموثق نفسه اللي بيتحكم في اختيار البنك (quiz-mix-core):
  // «صعب» و«متفوق» ليهم تعريف بعدد الخطوات وطبيعة الفكرة، مش وصف عام.
  const difficultyText = `${BAND_LABELS[input.difficulty]} — ${BAND_CRITERIA[input.difficulty]}`;

  const response = await generateContent(ai, {
    model: "",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              `أنت معلم خبير. أنشئ كويز اختيار من متعدد بلغة: ${input.languageName}.`,
              `المادة: ${input.subject}.`,
              input.topic ? `الموضوع/الدرس: ${input.topic}.` : "",
              `عدد الأسئلة: ${input.questionCount}. المستوى: ${difficultyText}.`,
            input.sourceText
              ? "الأسئلة كلها من النص المرفق فقط، ولا سؤال من بره. اقتبس أرقامه وأمثلته كما هي."
              : "",
            input.styleGuide ? input.styleGuide : "",
              `عمر الطالب: ${input.age} سنة، فاجعل الصياغة مناسبة له.`,
              "القواعد:",
              `الصيغ المطلوبة: ${formatsText}.`,
              "1) سؤال الاختيار (mcq): 4 خيارات بالضبط وإجابة صحيحة واحدة، وcorrect_index من 0 إلى 3.",
              "2) السؤال المكتوب (short_answer/long_answer/essay): options مصفوفة فاضية، وcorrect_index = null.",
              "3) لكل سؤال مكتوب: model_answer نص كامل، وscoring_points من 2 إلى 5 نقاط قصيرة تُمنح كل واحدة على حدة.",
              "4) وزّع الإجابات الصحيحة بين الأرقام ولا تجعلها كلها في موضع واحد.",
              "5) explanation: شرح موجز (جملة أو جملتان) لسبب صحة الإجابة.",
              "6) تأكد من صحة المعلومات والحسابات، ولا تكرر الأسئلة.",
              "7) لو لغة الكويز عربية: نص السؤال والخيارات والإجابة بالعربية الفصحى المدرسية، من غير أي لهجة عامية (كام، إيه، ليه، مش، عشان، بتاع). الأسئلة بتتطبع وتتوّزع على الطلبة، فالفصحى إلزامية حتى لو النص المصدر مكتوب بلهجة عامية.",
              "أعد JSON فقط وفق المخطط المحدد.",
            ]
              .filter(Boolean)
              .join("\n"),
          },
          // النص نفسه كان بيتقال للموديل إنه موجود ومايتقراش: التعليمات كانت
          // بتقول «الأسئلة من النص المرفق» والنص مايتحطش في الطلب خالص، فكان
          // الموديل بيولّد من معرفته ويقول إنه من الملف. بقى بيتحط هنا.
          ...(input.sourceText?.trim()
            ? [{ text: `نص المادة:\n${input.sourceText.trim()}` }]
            : []),
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: quizJsonSchema,
      temperature: 0.7,
    },
  }, undefined, { feature: "quiz", validate: (text) => { parseJson(text, quizResponseSchema); } });

  return parseJson(response.text, quizResponseSchema);
}


/* ------------------------------------------------------------------ */
/* قراءة ملف مادة الطالب (PDF)                                          */
/* ------------------------------------------------------------------ */

const materialReadSchema = z.object({
  readable: z.boolean(),
  reason: z.string().default(""),
  page_count: z.number().int().min(0).default(0),
  text: z.string().default(""),
});

const materialReadResponseSchema = {
  type: Type.OBJECT,
  properties: {
    readable: { type: Type.BOOLEAN },
    reason: { type: Type.STRING },
    page_count: { type: Type.INTEGER },
    text: { type: Type.STRING },
  },
  required: ["readable", "reason", "page_count", "text"],
};

export type MaterialReadResult = z.output<typeof materialReadSchema>;

/**
 * يقرأ ملف الطالب ويقول بصراحة هل النص مقروء.
 * الملفات الممسوحة غير الواضحة تُرفض هنا بدل ما نلخّص حاجة مخترعة.
 */
export async function readMaterialPdf(file: InlineFile): Promise<MaterialReadResult> {
  const ai = getClient();
  const response = await generateContent(ai, {
    model: "",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "أنت تقرأ ملف مذاكرة لطالب مصري (PDF).",
              "المطلوب:",
              "1) حدّد هل النص في الملف مقروء فعلًا: حروف واضحة، لا تشويش، لا قطع.",
              "2) لو الملف صور ممسوحة غير واضحة أو الخط غير مقروء أو الصفحات ناقصة، اجعل readable=false واذكر السبب بجملة واحدة بالعربية.",
              "3) لو مقروء، استخرج النص كما هو دون تلخيص ودون إضافة أي شيء من عندك، وحافظ على ترتيب الصفحات.",
              "4) page_count: عدد صفحات الملف.",
              "أعد JSON فقط وفق المخطط.",
            ].join("\n"),
          },
          filePart(file),
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: materialReadResponseSchema,
      temperature: 0,
    },
  }, undefined, { feature: "material_read", validate: (text) => { parseJson(text, materialReadSchema); } });

  return parseJson(response.text, materialReadSchema);
}


/* ------------------------------------------------------------------ */
/* ملخص مادة الطالب                                                     */
/* ------------------------------------------------------------------ */

const materialSummarySchema = z.object({
  title: z.string().default(""),
  overview: z.string().default(""),
  key_points: z.array(z.string()).default([]),
  definitions: z.array(z.object({ term: z.string(), meaning: z.string() })).default([]),
  formulas: z.array(z.string()).default([]),
  exam_tips: z.array(z.string()).default([]),
});

export type MaterialSummary = z.output<typeof materialSummarySchema>;

const materialSummaryResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    overview: { type: Type.STRING },
    key_points: { type: Type.ARRAY, items: { type: Type.STRING } },
    definitions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { term: { type: Type.STRING }, meaning: { type: Type.STRING } },
        required: ["term", "meaning"],
      },
    },
    formulas: { type: Type.ARRAY, items: { type: Type.STRING } },
    exam_tips: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["title", "overview", "key_points", "definitions", "formulas", "exam_tips"],
};

/**
 * ملخص من نص الطالب نفسه فقط. القاعدة الأولى: لا يضيف معلومة غير موجودة في النص.
 * لو النص مقتطع، لازم يقول كده في الملخص بدل ما يتعامل معاه كأنه كامل.
 */
export async function summarizeMaterial(input: {
  text: string;
  subject?: string | null;
  truncated: boolean;
  /** مرجع الأسلوب من الكتب الخارجية: تنظيم وتغطية، لا نص يُنقل. */
  styleGuide?: string | null;
}): Promise<MaterialSummary> {
  const ai = getClient();
  const response = await generateContent(ai, {
    model: "",
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "أنت تلخّص مادة مذاكرة لطالب مصري.",
              input.subject ? `المادة: ${input.subject}.` : "",
              "القواعد الصارمة:",
              "1) استخدم النص المرفق فقط. لا تضف معلومة أو مثالًا أو رقمًا مش موجود فيه.",
              "2) لو النص ناقص أو مش واضح في جزء منه، اذكر ذلك في overview بصراحة.",
              input.truncated
                ? "3) النص المرفق مقتطع من ملف أطول، فاذكر في overview إن الملخص يغطي الجزء المتاح فقط."
                : "",
              "4) key_points: من 5 إلى 10 نقاط، كل نقطة جملة واحدة قصيرة.",
              "5) definitions: المصطلحات اللي النص يعرّفها فقط، بالمعنى الوارد فيه.",
              "6) formulas: القوانين أو المعادلات كما وردت نصًا.",
              "7) exam_tips: من 2 إلى 4 ملاحظات مبنية على النص، لا نصائح عامة.",
              "8) اللغة عربية واضحة كما يكتب مدرس، لا ترجمة حرفية.",
              input.styleGuide
                ? `${input.styleGuide}\nالمراجع دي لتنظيم الملخص وتغطيته ومستواه بس. أي معلومة أو رقم في الملخص لازم يكون موجود في نص المادة المرفق، وممنوع نقله من المراجع.`
                : "",
              "أعد JSON فقط وفق المخطط.",
            ]
              .filter(Boolean)
              .join("\n"),
          },
          { text: `النص:\n${input.text}` },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: materialSummaryResponseSchema,
      temperature: 0.3,
    },
  }, undefined, { feature: "material_summary", validate: (text) => { parseJson(text, materialSummarySchema); } });

  return parseJson(response.text, materialSummarySchema);
}

/* ------------------------------------------------------------------ */
/* الملخصات: سريع / بسيط / مفصل للطالب، ومتقدم للمدرس                  */
/* ------------------------------------------------------------------ */

export const SUMMARY_KIND_IDS = ["quick", "simple", "detailed", "advanced"] as const;
export type { SummaryKindId };

const summarySectionSchema = z.object({
  heading: z.string().min(2),
  body: z.string().min(10),
  /** اقتباس حرفي من نص الملف؛ يُتحقق منه حتميًا قبل العرض. */
  quote: z.string().default(""),
});

const summaryContentSchema = z.object({
  title: z.string().min(2),
  intro: z.string().min(10),
  sections: z.array(summarySectionSchema).default([]),
  key_points: z.array(z.string().min(2)).default([]),
  definitions: z
    .array(z.object({ term: z.string().min(1), meaning: z.string().min(1) }))
    .default([]),
  formulas: z.array(z.string()).default([]),
  examples: z
    .array(z.object({ title: z.string().default(""), steps: z.array(z.string()).default([]) }))
    .default([]),
  mistakes: z.array(z.string()).default([]),
  exam_tips: z.array(z.string()).default([]),
  teaching_plan: z.array(z.string()).default([]),
  marking_notes: z.array(z.string()).default([]),
});

export type SummaryContent = z.output<typeof summaryContentSchema>;

const summaryResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    intro: { type: Type.STRING },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING },
          body: { type: Type.STRING },
          quote: { type: Type.STRING },
        },
        required: ["heading", "body", "quote"],
      },
    },
    key_points: { type: Type.ARRAY, items: { type: Type.STRING } },
    definitions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { term: { type: Type.STRING }, meaning: { type: Type.STRING } },
        required: ["term", "meaning"],
      },
    },
    formulas: { type: Type.ARRAY, items: { type: Type.STRING } },
    examples: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          steps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["title", "steps"],
      },
    },
    mistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
    exam_tips: { type: Type.ARRAY, items: { type: Type.STRING } },
    teaching_plan: { type: Type.ARRAY, items: { type: Type.STRING } },
    marking_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "title",
    "intro",
    "sections",
    "key_points",
    "definitions",
    "formulas",
    "examples",
    "mistakes",
    "exam_tips",
    "teaching_plan",
    "marking_notes",
  ],
};

/**
 * قواعد كل نوع. الفرق ليس عدد الكلمات: كل نوع بيقول إيه اللي يتشال
 * وإيه اللي يزيد، عشان «سريع» يفضل صفحة و«مفصل» يبقى مراجعة كاملة.
 */
const KIND_RULES: Record<SummaryKindId, string[]> = {
  quick: [
    "النوع: سريع. الطالب عنده دقايق قبل الحصة.",
    "intro: من جملتين إلى ثلاث، تقول الدرس ده إيه في سطرين.",
    "key_points: من 5 إلى 7 نقاط، كل نقطة سطر واحد.",
    "sections: سيبها مصفوفة فاضية.",
    "definitions: أهم 2 إلى 3 مصطلحات فقط.",
    "formulas: القوانين اللي لازم تفضل في الدماغ، لو فيه.",
    "examples و mistakes: سيبهم فاضيين.",
    "exam_tips: سيبها فاضية.",
  ],
  simple: [
    "النوع: بسيط. الطالب حاسس إن الدرس مش داخل دماغه.",
    "اكتب بجمل قصيرة، وفسّر كل فكرة بكلام يومي مفهوم.",
    "intro: من 3 إلى 4 جمل تقول الفكرة الكبيرة.",
    "sections: من 2 إلى 3 أقسام، كل قسم فكرة واحدة.",
    "key_points: من 6 إلى 8.",
    "definitions: من 3 إلى 5 بتعريف سهل.",
    "examples: مثال واحد محلول خطوة بخطوة.",
    "mistakes: سيبها فاضية.",
    "exam_tips: من 2 إلى 3.",
  ],
  detailed: [
    "النوع: مفصل. الطالب بيراجع الدرس كله.",
    "intro: من 3 إلى 4 جمل.",
    "sections: من 4 إلى 6 أقسام، كل قسم من 100 إلى 180 كلمة، بترتيب يبني بعضه على بعض.",
    "key_points: من 8 إلى 12.",
    "definitions: كل مصطلح في الدرس.",
    "formulas: كل قانون، وشرط استخدامه لو له شرط.",
    "examples: من مثال إلى مثالين محلولين بالخطوات.",
    "mistakes: من 3 إلى 5 أخطاء شائعة وسبب كل خطأ.",
    "exam_tips: من 3 إلى 5.",
  ],
  advanced: [
    "النوع: متقدم للمدرس، مش للطالب.",
    "اكتب بدقة: كل تعريف بصيغته الكاملة، وكل قانون بشروطه وحدوده.",
    "intro: من 4 إلى 6 جمل: إيه المادة، وإيه اللي الملخص بيغطيه، وإيه اللي بره تغطيته.",
    "sections: من 5 إلى 8 أقسام، كل قسم من 150 إلى 250 كلمة، فيها الشروط والاستثناءات والحالات الخاصة.",
    "key_points: من 10 إلى 15.",
    "definitions: التعريفات الدقيقة كما في المادة.",
    "formulas: كل قانون مع شروطه ومتى لا ينطبق.",
    "examples: من 2 إلى 3 أمثلة محلولة كاملة.",
    "mistakes: أخطاء الطلاب الشائعة وسبب كل خطأ.",
    "exam_tips: من 4 إلى 6.",
    "teaching_plan: من 4 إلى 6 خطوات لشرح الموضوع في الحصة، بالترتيب.",
    "marking_notes: من 3 إلى 6 نقاط تقول إيه اللي يفرق بين إجابة كاملة وإجابة ناقصة في التصحيح.",
  ],
};

/**
 * الفواصل بين المحاولات عند عطل مؤقت من المزوّد (ازدحام أو كوتة أو مهلة).
 * الضغط على الموديل بيعدّي في ثوانٍ، فمحاولة كمان بتنقذ الطلب بدل ما
 * المدرس ياخد خطأ وهو مستني. الخطأ الحقيقي بيظهر بعد آخر محاولة.
 */
const RETRY_DELAYS_MS = [800, 2000];

function isTransientProviderError(error: unknown): boolean {
  const code = aiErrorCode(error);
  return code === "busy" || code === "rate" || code === "timeout";
}

async function withTransientRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isTransientProviderError(error) || attempt >= RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

type GenerateContentParams = Parameters<GoogleGenAI["models"]["generateContent"]>[0];

/** الموديل نفسه مش موجود أو جوجل وقفته: نجرب اللي بعده في السلسلة. */
function isModelUnavailable(error: unknown): boolean {
  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return /404|not_found|not found|no longer available|is not supported for generatecontent/.test(raw);
}

/** هل الرد فيه نص فعلي (أو ملف داخل الرد) يستحق إنه يعدّي؟ */
function hasUsableText(result: unknown): boolean {
  try {
    const text = (result as { text?: unknown })?.text;
    if (typeof text === "string" && text.trim().length > 0) return true;
    const candidates = (result as { candidates?: unknown })?.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
      if (Array.isArray(parts) && parts.some((part) => (part as { inlineData?: unknown })?.inlineData)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/** النص من محتوى جوجل: رسالة واحدة أو أكتر، أجزاء نصية بس. */
function contentsToPrompt(contents: GenerateContentParams["contents"]): string {
  if (typeof contents === "string") return contents;
  if (!Array.isArray(contents)) return "";
  const chunks: string[] = [];
  for (const item of contents) {
    const parts = (item as { parts?: unknown })?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      const text = (part as { text?: unknown })?.text;
      if (typeof text === "string" && text.trim()) chunks.push(text);
    }
  }
  return chunks.join("\n\n");
}

/** هل في الطلب ملف مرفق (PDF/صورة)؟ المزوّدين التانيين نصّيين هنا، فمش بنبعتلهم ملفات. */
function hasInlineFile(contents: GenerateContentParams["contents"]): boolean {
  if (!Array.isArray(contents)) return false;
  for (const item of contents) {
    const parts = (item as { parts?: unknown })?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if ((part as { inlineData?: unknown })?.inlineData) return true;
    }
  }
  return false;
}

function systemInstructionToText(config: GenerateContentParams["config"]): string | undefined {
  const raw = (config as { systemInstruction?: unknown } | undefined)?.systemInstruction;
  if (typeof raw === "string") return raw;
  const parts = (raw as { parts?: unknown } | undefined)?.parts;
  if (Array.isArray(parts)) {
    const text = parts
      .map((part) => (part as { text?: unknown })?.text)
      .filter((value): value is string => typeof value === "string")
      .join("\n");
    return text || undefined;
  }
  return undefined;
}

/** خيارات الراوتر: اسم الميزة للسجل، والتحقق من شكل الرد قبل ما نعتبره نجاح. */
interface GenerateOptions {
  feature: string;
  validate?: (text: string) => void;
  /**
   * سلسلة موديلات لهذا النداء بدل السلسلة العامة. بتتستخدم لما سطح معيّن
   * يبقى موديله الأول مش متاح على المفتاح اللي شغال: المدرّس مثلًا كان كل
   * نداء بيبلع محاولة فاشلة على 3.1 (حد معدل) قبل ما 3.5 يرد، وده 12 ثانية
   * صمت في أول تحليل بيشوفه الطالب.
   */
  models?: string[];
}

/**
 * نداء واحد للذكاء الاصطناعي، على مستوى المزوّدين لا الموديلات.
 *
 * الترتيب: موديلات جوجل الأساسية والبديلة، وبعدها Groq، وبعدها OpenRouter.
 * أي عطل (حد، مهلة، خطأ، موديل متوقف، رد فاضي، رد مش مطابق للمخطط) بينقلنا
 * للمزوّد اللي بعده بدل ما الطالب ياخد خطأ. الرد الفاضي عمره ما بيعدّي.
 *
 * الطلبات اللي فيها ملف مرفق (PDF/صورة) بتفضل على جوجل بس، لأن سلاسل Groq
 * وOpenRouter هنا نصّية؛ لو جوجل وقعت، الخطأ بيظهر لصاحبه بدل ما نبعت ملفًا
 * لموديل مايقراهوش.
 *
 * موديل محدّد صراحةً (مقارنة موديلات) بيتنادى لوحده وفشله بيظهر لصاحبه.
 */
/**
 * سقف الإنفاق العالمي اليومي بيتحسب هنا مرة واحدة لكل نداء منطقي —
 * نقطة الاختناق للشات والتصحيح وتوليد الامتحانات والكويزات والملخصات،
 * وبداخلها failover المزوّدين. المسارات اللي بتنادي موديل مباشرة
 * (contest/exam-verifier/ingestion/quiz-verify/quiz-grounding) بتعدّ على
 * نفس السقف من عندها. الآلية والتوثيق في ai-global-cap-policy.ts.
 */
async function generateContent(
  ai: GoogleGenAI,
  params: GenerateContentParams,
  onModelUsed?: (model: string) => void,
  options?: GenerateOptions
) {
  const feature = options?.feature ?? "ai";
  await assertAiGlobalDailyCap(feature);
  // سلسلة الموديلات والمزوّدين بتشتغل لما الشاشة ماتحددش موديل (model: "").
  // تحديد موديل بالاسم معناه مقارنة صريحة: بيتنادى لوحده وفشله بيظهر لصاحبه.
  const requested = (params.model ?? "").trim();
  const attempts: AttemptRecord[] = [];
  const validate = options?.validate;
  let lastError: unknown = null;
  let lastText = "";

  const callModel = async (model: string) => {
    const startedAt = Date.now();
    try {
      const result = await withTransientRetry(() => ai.models.generateContent({ ...params, model }));
      // الرد الفاضي مش نجاح: بعض الموديلات بترجّع 200 ونص فاضي. لو مشينا
      // بيه، الطالب بيشوف «مشكلة» أو بطاقة فاضية.
      if (!hasUsableText(result)) {
        throw new Error("empty_response: الموديل رجّع رد فاضي بلا نص.");
      }
      if (validate) validate(result.text ?? "");
      attempts.push({ provider: "google", model, outcome: "ok", ms: Date.now() - startedAt });
      return result;
    } catch (error) {
      lastError = error;
      const raw = error instanceof Error ? error.message : String(error);
      const code = aiErrorCode(error);
      attempts.push({
        provider: "google",
        model,
        outcome: "failed",
        code: validate ? (aiErrorCode(error) === "unknown" ? "invalid" : code) : code,
        ms: Date.now() - startedAt,
      });
      console.error(`[gemini] ${model} failed: ${raw.slice(0, 200)}`);
      throw error;
    }
  };

  if (requested) {
    // مقارنة موديلات: الفشل يظهر لصاحبه، مفيش تبديل خفي.
    const result = await callModel(requested);
    onModelUsed?.(requested);
    return result;
  }

  const chain = options?.models?.length ? options.models : modelChain();
  // دورتين على السلسلة. جولة واحدة كانت بتفشل لما موديلين جوجل يرجّعوا 503
  // «ضغط عالي» في نفس اللحظة: قياس على ٥ صور تليفون، ٢ منهم فشلوا تمامًا
  // (404 من موديل متقاعد + 503 من الاتنين)، والطالب بياخد «ارفع نسخة أوضح»
  // وهو رافع صورة سليمة. الضغط بيهدى في ثواني، فدورة تانية أرخص من رسالة غلط.
  for (let round = 0; round < 2; round += 1) {
    if (round > 0) await new Promise((resolve) => setTimeout(resolve, 3000));
    for (const model of chain) {
      try {
        const result = await callModel(model);
        if (model !== chain[0]) console.info(`[gemini] answered by fallback model ${model}`);
        onModelUsed?.(model);
        await logAiRequest({ feature, provider: "google", model, attempts, outcome: "ok" });
        return result;
      } catch {
        // نكمّل: الموديل اللي بعده، وبعد كده مزوّد تاني.
      }
    }
  }

  if (hasInlineFile(params.contents)) {
    await logAiRequest({ feature, provider: null, model: null, attempts, outcome: "failed_file_request" });
    throw lastError ?? new Error("كل موديلات جوجل فشلت، والطلب فيه ملف مرفق.");
  }

  const config = params.config as { responseSchema?: unknown } | undefined;
  const failover = await failoverAcrossProviders({
    feature,
    system: systemInstructionToText(params.config),
    prompt: contentsToPrompt(params.contents),
    jsonSchema: geminiSchemaToJsonSchema(config?.responseSchema),
    validate,
    attempts,
  });
  onModelUsed?.(`${failover.provider}:${failover.model}`);
  // شكل الرد زي ما شاشات الاتصال متعوّدة عليه: نص بس.
  return { text: failover.text } as unknown as Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
}

/**
 * الملخص رجع، لكن مش بالمستوى المطلوب (JSON غلط أو ناقص حتى بعد
 * إعادة الإصلاح الواحدة لموضوع فقط). المستدعي بيفرّق: موضوع
 * فقط/بنك بيردّ الحصة برسالة واضحة، ومصدر وفّره المستخدم بيحتفظ
 * بالحصة عشان المحاولة ما تتكررش ببلاش على نفس المصدر الناقص.
 */
export class SummaryRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SummaryRejectedError";
  }
}

export interface GenerateSummaryInput {
  kind: SummaryKindId;
  /**
   * نوع المصدر كما يراه المستخدم ويتوسم بيه الملخص: ملف رفعه، نص
   * لصقه، مادة موثّقة من بنك الأسئلة (bank)، أو موضوع فقط بلا مصدر
   * (none). اسم الموضوع وحده كافٍ للتوليد للمدرس والطالب؛ الملف
   * والنص اختياريان لا إلزاميان.
   */
  sourceKind?: "file" | "text" | "bank" | "none";
  subject: string;
  topic?: string | null;
  /**
   * نص المصدر: ملف مستخرج أو نص ملصوق (الملخص منه فقط والاقتباسات
   * تُتحقق منه)، أو مادة تأريض من البنك مع sourceKind="bank" (مرجع
   * موثّق يُبنى عليه، بلا اقتباسات).
   */
  sourceText?: string | null;
  /** ملف يُرسل للنموذج مباشرة (مدرس). لا اقتباسات معه لأننا لا نملك نصه. */
  sourceFile?: InlineFile | null;
  /** النص مقصوص من ملف أطول. */
  truncated?: boolean;
  languageName?: string;
  age?: number;
  /** مرجع الأسلوب من الكتب الخارجية: تنظيم وتغطية، لا نص يُنقل. */
  styleGuide?: string | null;
}

/**
 * يولّد ملخصًا واحدًا بنوعه. لا يخترع مصدرًا: نص أو ملف وفّره
 * المستخدم، أو مادة بنك موثّقة، وإلا موضوع فقط يقول بصراحة إنه بلا
 * مصدر مرفق — للمدرس المتقدم زي الطالب، اسم الموضوع كافٍ.
 */
export async function generateSummary(input: GenerateSummaryInput): Promise<SummaryContent> {
  const hasText = Boolean(input.sourceText?.trim());
  const hasFile = Boolean(input.sourceFile);

  const ai = getClient();
  const languageName = input.languageName ?? "العربية";

  const sourceKind = input.sourceKind ?? (hasFile ? "file" : hasText ? "text" : "none");
  const sourceWord = sourceKind === "file" ? "الملف" : "النص";

  const sourceRules =
    hasText && sourceKind === "bank"
      ? [
          "المصدر: مادة موثّقة من بنك أسئلة المنصة عن الموضوع ده (أسئلة وشروح مرفقة تحت). ابنِ الملخص عليها أولًا: التعريفات والقوانين والأمثلة اللي فيها هي الأساس، وكمّل نقاط الموضوع القياسية الناقصة من معرفتك بالمادة من غير ما تناقضها.",
          "متكتبش quote في أي قسم، ومتذكرش رقم صفحة ولا اسم كتاب ولا فصل ولا اسم مصدر — مادة البنك مرجع تأريض، مش نص يُقتبس منه أو يُنسب له.",
          "متقولش إن المستخدم رفع ملفًا أو لصق نصًا، ومتدّعيش إن مادة البنك بتغطي الموضوع كله.",
        ]
      : hasText
        ? [
            sourceKind === "file"
              ? "المصدر: ملف رفعه المستخدم، فقول «الملف» مش «النص المرفق»."
              : "المصدر: نص لصقه المستخدم بنفسه، فقول «النص» أو «النص اللي لصقته». ممنوع تقول «النص المرفق» أو «الملف المرفق» — مفيش حاجة اترفعت.",
            `المصدر: ${sourceWord} اللي المستخدم وفّره. كل حاجة في الملخص لازم تكون موجودة فيه.`,
            "لكل قسم في sections اكتب quote: جملة منقولة حرفيًا من النص، من 5 إلى 20 كلمة، بنفس الكلمات والترتيب. ممنوع تغيير كلمة أو إضافة تشكيل مش موجود.",
            input.truncated
              ? "النص المرفق مقتطع من ملف أطول، فاذكر في intro إن الملخص يغطي الجزء المتاح فقط."
              : "",
          ]
        : [
            sourceKind === "file"
              ? "مافيش نص مستخرج، لكن فيه ملف مرفوع. اعتمد عليه، ومتقولش إن المستخدم لصق نصًا."
              : "المصدر: اسم الموضوع فقط، من غير ملف أو نص مرفق. اكتب ملخص الموضوع من المعرفة المستقرة في المادة، ومتقولش إن فيه ملفًا أو نصًا مرفقًا ولا إن الملخص من كتاب أو مذكرة بعينها.",
            "متكتبش quote في أي قسم، ومتذكرش رقم صفحة ولا اسم كتاب ولا فصل ولا مرجع، لأن مفيش مصدر تقتبس منه — الاقتباس أو المرجع المخترع ممنوع تمامًا.",
            sourceKind === "file"
              ? ""
              : "لو اسم الموضوع غامض أو مش معروف في المادة دي، قول كده بصراحة في intro واكتب أقرب ملخص ممكن للمعنى الأرجح، من غير اختراع حقائق.",
          ];

  const instructions = [
    // صوت المنتج المشترك: نفس القواعد على كل سطح بيكلم موديل.
    ...SHARED_VOICE_RULES,
    input.kind === "advanced"
      ? `أنت بتجهز ملخصًا متقدمًا لمدرس ${input.subject} في مصر، للتحضير والتصحيح وإرساله لطلابه. القارئ هو المدرس نفسه: ممنوع تخاطبه كطالب، وممنوع تقول «مدرسك» أو «مذكرتك للمذاكرة» أو أي صياغة تفترض إن فيه مدرس بيشرح له.`
      : "أنت بتلخّص مادة مذاكرة لطالب في الثانوية في مصر.",
    `المادة: ${input.subject}.`,
    input.topic ? `الموضوع/الدرس: ${input.topic}.` : "",
    `لغة الكتابة: ${languageName}.`,
    input.age ? `عمر الطالب: ${input.age} سنة.` : "",
    ...KIND_RULES[input.kind],
    // حد أدنى صريح من أول محاولة لموضوع فقط/بنك: «كل مصطلح» لوحدها
    // كانت بتخلي النموذج يرجّع مصطلحين أحيانًا فيترفض الملخص كله.
    ...(hasFile || (hasText && sourceKind !== "bank")
      ? []
      : [
          `حد أدنى إلزامي قبل الرد: key_points على الأقل ${summaryMinimums(input.kind, false).keyPoints}` +
            (summaryMinimums(input.kind, false).sections
              ? `، sections على الأقل ${summaryMinimums(input.kind, false).sections}`
              : "") +
            (summaryMinimums(input.kind, false).definitions
              ? `، definitions على الأقل ${summaryMinimums(input.kind, false).definitions} مصطلحات مختلفة بمعانيها`
              : "") +
            (summaryMinimums(input.kind, false).teachingPlan
              ? `، teaching_plan على الأقل ${summaryMinimums(input.kind, false).teachingPlan}، marking_notes على الأقل ${summaryMinimums(input.kind, false).markingNotes}`
              : "") +
            ". أقل من كده الرد بيترفض.",
        ]),
    ...sourceRules.filter(Boolean),
    "قواعد عامة:",
    input.kind === "advanced"
      ? "0) الأسلوب: بتكتب للمدرس عن موضوع في مادته، مش بتكلم طالب. ممنوع التحية أو النداء أو «يا بطل» أو «عزيزي» أو «أهلاً بك» أو «مدرسك». الأسلوب زي ملخص تحضير كتبه مدرس شاطر: هادي، مباشر، بضمير الغائب."
      : "0) الأسلوب: بتكتب عن الموضوع، مش بتكلم الطالب. ممنوع التحية أو النداء أو «يا بطل» أو «عزيزي» أو «أهلاً بك». الأسلوب زي ورقة مذاكرة كتبها مدرس شاطر: هادي، مباشر، بضمير الغائب.",
    `1) التزم بالموضوع المطلوب فقط داخل مادة ${input.subject}، ومتوسّعش لمواضيع أو مواد تانية.`,
    "2) اللغة عربية واضحة كما يكتب مدرس، مش ترجمة حرفية.",
    "2أ) بالعربي المصري اللي المدرس بيكتب بيه لطلابه: «لما الجسم يتحرك»، «يعني»، «بنسيب». ممنوع الفصحى الأكاديمية المترجمة زي «فإن سرعته تتغير بمقدار متساوٍ» أو «يعتمد هذا المفهوم على». لو الجملة تتحكي في القهوة كده، فهي صح.",
    // قاعدة الاستناد الصارمة لمصدر وفّره المستخدم بس؛ البنك والموضوع
    // فقط بيكمّلوا من المعرفة المستقرة، فالقاعدة دي كانت هتخنقهم.
    hasFile || (hasText && sourceKind !== "bank")
      ? `2ب) كل جملة في أي قسم لازم تكون مستندة على جملة موجودة في المصدر. ممنوع تضيف تفسيرًا أو تعميمًا أو سببًا مش مكتوب في المصدر، حتى لو صح علميًا. اللي عايز تضيفه من بره المصدر يتكتب في سطر لوحده في آخر القسم يبدأ بـ «مش في المصدر:» — وساعتها ${input.kind === "advanced" ? "المدرس" : "الطالب"} عارف إنه زيادة عليك مش على المادة.`
      : "2ب) كل معلومة لازم تكون مستقرة وصحيحة في المادة؛ اللي مش متأكد منه متكتبهوش، وممنوع اختراع أرقام أو أسماء أو تواريخ أو نسب.",
    "3) تأكد من صحة أي حساب أو قانون قبل ما تكتبه.",
    hasFile || (hasText && sourceKind !== "bank")
      ? "4) لو النص المرفق ميديش معلومة عن جزء من الموضوع، قول كده في intro بدل ما تخترع."
      : "4) لو جزء من الموضوع مش مؤكد عندك، سيبه وقول في intro إن الملخص بيغطي الأساسيات المؤكدة، بدل ما تخترع.",
    "4ج) ممنوع ادعاء إن الملخص من «الكتاب» أو «المقرر» أو صفحة أو فصل بعينه؛ المصدر هو اللي اتقال فوق بالظبط، وخلاص.",
    "4هـ) كل نقطة في أي قائمة (key_points، formulas، mistakes، exam_tips، teaching_plan، marking_notes) لازم تضيف معلومة جديدة. ممنوع تكرار نفس الفكرة بصياغة تانية، وممنوع نقطة تعيد تعريفًا فوقها. عدد النقاط على قدر اللي المحتوى يدعمه، مش عدد ثابت.",
    "4د) ممنوع الحشو: «بدقة متناهية»، «دون أي لبس»، «بكل سهولة»، «غاية في الأهمية». كل جملة لازم تضيف معلومة أو تتشال.",
    hasFile || hasText
      ? "4ب) الطول يتبع المصدر: لو المصدر قصير، اكتب أقسامًا أقل وكل قسم يغطي اللي في المصدر فعلًا. ممنوع تكرار نفس المعنى بصياغات مختلفة عشان توصل عدد كلمات أو عدد أقسام."
      : "4ب) الطول يتبع الموضوع: غطِّ أجزاءه الحقيقية من غير حشو ولا تكرار نفس المعنى بصياغات مختلفة عشان توصل عدد كلمات أو عدد أقسام.",
    "5) كل الحقول موجودة في الرد؛ اللي مش مطلوب في النوع ده يبقى مصفوفة فاضية.",
    "أعد JSON فقط وفق المخطط المحدد.",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: instructions }];

  if (input.styleGuide) {
    parts.push({
      text: `${input.styleGuide}\nالمراجع دي لتنظيم الملخص وتغطيته ومستواه بس، وممنوع نقل أي معلومة أو رقم أو صياغة منها إلى الملخص.`,
    });
  }
  if (hasText) {
    parts.push({
      text:
        sourceKind === "bank"
          ? `مادة موثّقة من بنك الأسئلة عن الموضوع:\n${input.sourceText!.trim()}`
          : `نص المادة:\n${input.sourceText!.trim()}`,
    });
  }
  if (hasFile) {
    parts.push({ text: "ملف المادة المرفق:" });
    parts.push(filePart(input.sourceFile!));
  }

  const hasUserSource = hasFile || (hasText && sourceKind !== "bank");
  // محاولة أصلية + إعادة إصلاحية واحدة لموضوع فقط/بنك لو رجع
  // ناقص (مصطلحات/أقسام أقل من الحد). كل محاولة نداء منطقي
  // لوحده بيعدّي على سقف الـAI العام في generateContent، فالإصلاح
  // جوه حدود الإنفاق مش براها. فشل الإصلاح = SummaryRejectedError
  // والمستدعي بيردّ الحصة وبيقول رسالة واضحة.
  let repairNote: string | null = null;
  for (let attempt = 0; ; attempt += 1) {
    const attemptParts = repairNote
      ? [...parts, { text: repairNote }]
      : parts;
    const response = await generateContent(ai, {
      model: "",
      contents: [{ role: "user", parts: attemptParts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: summaryResponseSchema,
        temperature: input.kind === "advanced" || input.kind === "detailed" ? 0.2 : 0.35,
      },
    }, undefined, { feature: "summary", validate: (text) => { parseJson(text, summaryContentSchema); } });

    let parsed: SummaryContent;
    try {
      parsed = parseJson(response.text, summaryContentSchema);
    } catch (error) {
      throw new SummaryRejectedError(error instanceof Error ? error.message : String(error));
    }

    const content = dedupeSummaryLists(parsed);
    // التراخي في الاكتمال لمصدر قصير وفّره المستخدم بس؛ البنك
    // والموضوع فقط ملخصات كاملة بأقسامها ومصطلحاتها.
    const issues = summaryCompletenessIssues(
      {
        keyPoints: content.key_points.length,
        sections: content.sections.length,
        definitions: content.definitions.length,
        teachingPlan: content.teaching_plan.length,
        markingNotes: content.marking_notes.length,
      },
      input.kind,
      hasUserSource
    );
    if (issues.length === 0) return content;
    if (!shouldRepairSummary({ sourceKind, attempt })) {
      throw new SummaryRejectedError(`الملخص رجع ناقص: ${issues.join("؛ ")}`);
    }
    console.warn(`summary incomplete, one repair attempt: ${issues.join("; ")}`);
    repairNote = summaryRepairInstruction(issues, input.kind, hasUserSource);
  }
}

/**
 * رد المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * سطح نصّي حر: بياخد البرومبت كامل ويرجّع نص. الموديل مش محدد بالاسم، فالراوتر
 * بيجرّب سلسلته لو الأساسي وقع - نفس مسار باقي الأسطح، عشان عطل مزوّد واحد
 * ما يقفلش الشات.
 */
export async function coachReply(input: { prompt: string; feature?: string }): Promise<string> {
  const ai = getClient();
  const response = await generateContent(
    ai,
    {
      model: "",
      contents: [{ role: "user", parts: [{ text: input.prompt }] }],
      config: { temperature: 0.4 },
    },
    undefined,
    {
      feature: input.feature ?? "quiz-coach",
      // المدرّس بيبدأ بـ3.5: على مفتاح المنصة 3.1 بيرجع «حد معدل» في كل نداء،
      // والطالب بيقعد مستني التحليل. لو 3.5 وقع، السلسلة بتكمّل زي ما هي.
      models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"],
    }
  );
  // قياس التكلفة الحقيقية: التوكنز اللي الطلب استهلكها فعلًا. سطر واحد في اللوج
  // لكل نداء، عشان «الكويز بيكلّف كام» يتقاس من الاستخدام مش من تقدير.
  const usage = response.usageMetadata;
  console.info(
    `[coach] usage ${JSON.stringify({
      prompt_tokens: usage?.promptTokenCount ?? null,
      output_tokens: usage?.candidatesTokenCount ?? null,
      total_tokens: usage?.totalTokenCount ?? null,
    })}`
  );
  return (response.text ?? "").trim();
}
