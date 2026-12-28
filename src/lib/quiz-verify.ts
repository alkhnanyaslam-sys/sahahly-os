import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import { getModel } from "./gemini";
import {
  assertAiGlobalDailyCap,
  isAiGlobalDailyCapError,
} from "@/lib/ai-global-cap";

/**
 * التحقق من مفتاح إجابة أسئلة الاختيار من متعدد قبل عرضها للطالب.
 *
 * السبب: النموذج يكتب السؤال والخيارات ومفتاح الإجابة معًا، ولا شيء يتحقق منها.
 * رصدنا سؤالًا مفتاحه غلط وشرحه لا يجمع حسابيًا. هنا نتحقق بطبقتين:
 *  1) تحقّق حتمي بلا نموذج: بنية السؤال، صحة أي معادلة داخل الشرح،
 *     وهل الشرح ينتهي إلى قيمة هي فعلًا الخيار الذي اختاره المفتاح.
 *  2) حلّ مستقل: ندعو النموذج يحل السؤال دون أن يرى المفتاح ولا الشرح،
 *     ونقارن اختياره بالمفتاح.
 * أي سؤال يفشل في أي طبقة لا يُعرض. لا استثناءات.
 */

export interface VerifiableQuestion {
  format: string;
  question: string;
  options: string[];
  correct_index: number | null;
  explanation: string;
}

const AR_DIGITS = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";

function toLatinDigits(value: string): string {
  // النموذج قد يكتب أرقامًا عربية-هندية داخل الشرح؛ نحوّلها قبل أي حساب.
  return value.replace(/[\u0660-\u0669]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

function normalizeMath(value: string): string {
  return toLatinDigits(value ?? "")
    .replace(/[×✕]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−–—]/g, "-");
}

/** يحسب تعبيرًا حسابيًا بسيطًا (أرقام، + - * / ^ وأقواس) أو يعيد null. */
export function evalArithmetic(raw: string): number | null {
  let expr = normalizeMath(raw).trim().replace(/\.$/, "").replace(/\s+/g, "");
  if (!expr) return null;
  // الجذر التربيعي: √25 أو √(25)
  expr = expr.replace(/√\(?([0-9.]+)\)?/g, (_m, n: string) => {
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? String(Math.sqrt(v)) : "NaN";
  });
  if (!/^[0-9+\-*/().^]+$/.test(expr)) return null;
  expr = expr.replace(/\^/g, "**");
  if (!/^[0-9+\-*/().*]+$/.test(expr)) return null;
  try {
    // تقييم آمن: نتحقق من الشكل أعلاه ثم نستخدم Function على تعبير محدود.
    const fn = new Function(`"use strict"; return (${expr});`) as () => unknown;
    const value = fn();
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** كل سلسلة «أ = ب = ج» داخل الشرح، مع قيمة كل طرف إن أمكن حسابها. */
function arithmeticRuns(explanation: string): { segments: string[]; values: (number | null)[] }[] {
  const text = normalizeMath(explanation).replace(/[،؛\n]/g, " ");
  const runs: { segments: string[]; values: (number | null)[] }[] = [];
  const matches = text.match(/[^=]{1,60}(?:=[^=]{1,60})+/g) ?? [];
  for (const run of matches) {
    const segments = run.split("=").map((s) => s.trim());
    if (segments.length < 2) continue;
    runs.push({ segments, values: segments.map((s) => evalArithmetic(s)) });
  }
  return runs;
}

/** مشاكل يمكن إثباتها بلا نموذج. قائمة فاضية = لا شيء مؤكد الخطأ. */
export function deterministicProblems(item: VerifiableQuestion): string[] {
  const problems: string[] = [];
  const options = (item.options ?? []).map((o) => (o ?? "").trim());

  if (options.length !== 4) problems.push(`عدد الخيارات ${options.length} لا 4`);
  if (new Set(options).size !== options.length) problems.push("خيارات مكررة");
  if (options.some((o) => o.length === 0)) problems.push("خيار فاضي");

  const index = item.correct_index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index > 3) {
    problems.push("مفتاح الإجابة خارج 0..3");
    return problems;
  }

  for (const run of arithmeticRuns(item.explanation ?? "")) {
    const known = run.values.filter((v): v is number => v !== null);
    if (known.length < 2) continue;
    const first = known[0]!;
    for (const value of known.slice(1)) {
      if (Math.abs(value - first) > 1e-6) {
        problems.push(`معادلة غلط في الشرح: ${run.segments.join(" = ")}`);
        break;
      }
    }
  }

  const optionValues = options.map((o) => evalArithmetic(o));
  if (optionValues.every((v): v is number => v !== null)) {
    let last: number | null = null;
    for (const run of arithmeticRuns(item.explanation ?? "")) {
      const known = run.values.filter((v): v is number => v !== null);
      if (known.length > 0) last = known[known.length - 1]!;
    }
    if (last !== null) {
      const matches = optionValues
        .map((v, i) => (Math.abs(v - last!) < 1e-9 ? i : -1))
        .filter((i) => i >= 0);
      if (matches.length > 0 && !matches.includes(index)) {
        problems.push(
          `الشرح ينتهي إلى ${last} وهو الخيار ${matches[0]} (${options[matches[0]]})، والمفتاح يقول الخيار ${index} (${options[index]})`
        );
      } else if (matches.length === 0 && Math.abs(optionValues[index]! - last) > 1e-9) {
        problems.push(`الشرح ينتهي إلى ${last} وليس أي خيار، والمفتاح يقول ${options[index]}`);
      }
    }
  }

  return problems;
}

/* ------------------------------------------------------------------ */
/* الطبقة الثانية: حلّ مستقل بلا رؤية المفتاح                            */
/* ------------------------------------------------------------------ */

const solutionSchema = z.object({
  solutions: z.array(
    z.object({
      id: z.number().int(),
      index: z.number().int().min(0).max(3),
      value: z.string().default(""),
    })
  ),
});

const solutionJsonSchema = {
  type: Type.OBJECT,
  properties: {
    solutions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.INTEGER },
          index: { type: Type.INTEGER },
          value: { type: Type.STRING },
        },
        required: ["id", "index", "value"],
      },
    },
  },
  required: ["solutions"],
} as const;

/**
 * حجم دفعة الحلّ. الدفعة الواحدة اللي تفشل بتسقط أسئلتها هي بس، مش الكويز كله:
 * كويز 10 أسئلة كان بيتحل في نداء واحد، ونداء واحد يفشل (شبكة، حصة، رد مش
 * مفهوم) كان بيضيّع الكويز كله برسالة واحدة. دلوقتي الفشل محصور في دفعته.
 */
const SOLVER_BATCH = 8;

/** محاولة واحدة على دفعة أسئلة. بترمي لو النداء نفسه فشل. */
async function solveBatch(
  items: { id: number; question: string; options: string[] }[]
): Promise<Map<number, number>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY غير مضبوط، فلا يمكن التحقق من مفاتيح الإجابات.");
  if (items.length === 0) return new Map();
  // سقف الإنفاق العالمي اليومي: نداء منطقي لكل دفعة حل، قبل سلسلة
  // الموديلات. بلوغ السقف بيرمي AiGlobalDailyCapError وبيوقف باقي
  // الدفعات في solveIndependently (الأسئلة بتتسقط غير متحقق منها).
  await assertAiGlobalDailyCap("quiz_verify");

  const client = new GoogleGenAI({ apiKey });
  // الموديل الصغير بيرجع 503 «ضغط عالي» في الذروة، والفشل ده كان بيسقّط دفعة
  // أسئلة كاملة (والطالب بياخد 502 بدل كويز). بنجرّب موديل بديل قبل ما نسقط.
  const chain = Array.from(new Set([getModel(), "gemini-3.5-flash-lite"]));
  let lastError: unknown = null;
  for (const model of chain) {
  try {
  const response = await client.models.generateContent({
    // نفس موديل باقي المنصة: المتغير لو مضبوط، وإلا الافتراضي الحالي.
    // الموديل المتقاعد مبيتبعتش خالص — 404 هنا بيوقف توليد الكويز كله.
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "أنت تصحّح أسئلة اختيار من متعدد. ستحصل على السؤال وخياراته فقط.",
              "حلّ كل سؤال بنفسك من أول مبدأ، ولا تفترض أن أي خيار صحيح لأنه موجود.",
              "أعد لكل سؤال: id كما هو، وindex رقم الخيار الصحيح من 0 إلى 3،",
              "وvalue القيمة العددية النهائية إن كان السؤال حسابيًا (اتركها فاضية إن لم يكن).",
              "لو السؤال نفسه غامض أو ناقص المعلومات أو لا يمكن حله، اختر الخيار الأقرب وأعد value بالنص \"unclear\".",
              "",
              JSON.stringify(
                items.map((q) => ({ id: q.id, question: q.question, options: q.options })),
                null,
                2
              ),
            ].join("\n"),
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: solutionJsonSchema,
      temperature: 0,
    },
  });

  const text = response.text;
  if (!text) throw new Error("النموذج لم يعد بحل للأسئلة.");
  const parsed = solutionSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("صيغة حل النموذج غير مفهومة.");
  return new Map(parsed.data.solutions.map((s) => [s.id, s.index]));
  } catch (error) {
    lastError = error;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[quiz-verify] ${model} فشل حل الدفعة: ${message.slice(0, 140)}`);
  }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * يحلّ الأسئلة في دفعات صغيرة. دفعة تفشل بعد محاولتين بتسقط أسئلتها هي بس
 * (وترجع «تعذر حل السؤال»)، والباقي بيكمل.
 *
 * الضمانة الأصلية باقية: مفيش سؤال بيتعرض من غير ما مفتاحه يتحقق. اللي اتغيّر
 * إن نداء واحد فاشل مابقاش يضيّع الكويز كله — كان نداء واحد لكل الأسئلة،
 * فأي عطل فيه كان بيرجّع 502 للطالب بدل كويز فيه سؤال واحد مش متحقق.
 */
async function solveIndependently(
  items: { id: number; question: string; options: string[] }[]
): Promise<Map<number, number>> {
  const solved = new Map<number, number>();
  for (let start = 0; start < items.length; start += SOLVER_BATCH) {
    const chunk = items.slice(start, start + SOLVER_BATCH);
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const part = await solveBatch(chunk);
        part.forEach((index, id) => solved.set(id, index));
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        // بلوغ سقف الإنفاق اليومي مش عطل عابر: مفيش إعادة ولا دفعات تانية.
        if (isAiGlobalDailyCapError(error)) break;
      }
    }
    if (lastError && isAiGlobalDailyCapError(lastError)) {
      console.warn("[quiz-verify] سقف الإنفاق اليومي وصل، باقي الدفعات مش هتتحل.");
      break;
    }
    if (lastError) {
      const message = lastError instanceof Error ? lastError.message : String(lastError);
      console.warn(`[quiz-verify] دفعة من ${chunk.length} سؤال ما اتحلّتش: ${message.slice(0, 160)}`);
    }
  }
  return solved;
}

export interface VerificationResult<T extends VerifiableQuestion> {
  kept: T[];
  dropped: { question: T; reasons: string[] }[];
}

/**
 * يرجع الأسئلة التي ثبت مفتاحها فقط. لو فشل الحلّ المستقل نفسه (شبكة/نموذج)
 * ترمي الدالة استثناءً: الأسئلة لا تُعرض بلا تحقق.
 */
export async function verifyQuizQuestions<T extends VerifiableQuestion>(
  items: T[]
): Promise<VerificationResult<T>> {
  const kept: T[] = [];
  const dropped: { question: T; reasons: string[] }[] = [];
  const mcq = items.filter((q) => q.format === "mcq");

  const deterministic = new Map<T, string[]>();
  for (const item of mcq) {
    const problems = deterministicProblems(item);
    if (problems.length > 0) deterministic.set(item, problems);
  }

  const toSolve = mcq.filter((q) => !deterministic.has(q));
  const solutions = await solveIndependently(
    toSolve.map((q, i) => ({ id: i + 1, question: q.question, options: q.options }))
  );

  const order = new Map<T, number>(toSolve.map((q, i) => [q, i + 1]));

  for (const item of items) {
    if (item.format !== "mcq") {
      kept.push(item);
      continue;
    }
    const problems = deterministic.get(item);
    if (problems) {
      dropped.push({ question: item, reasons: problems });
      continue;
    }
    const id = order.get(item);
    const solved = id === undefined ? undefined : solutions.get(id);
    if (solved === undefined) {
      dropped.push({ question: item, reasons: ["تعذر حل السؤال للتحقق من مفتاحه"] });
      continue;
    }
    if (solved !== item.correct_index) {
      dropped.push({
        question: item,
        reasons: [
          `الحل المستقل اختار الخيار ${solved} (${item.options[solved] ?? "—"}) والمفتاح يقول ${item.correct_index} (${item.options[item.correct_index ?? 0] ?? "—"})`,
        ],
      });
      continue;
    }
    kept.push(item);
  }

  return { kept, dropped };
}
