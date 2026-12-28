/**
 * الفحص المستقل لسؤال امتحان مولّد.
 *
 * السبب: الفحص الحسابي (exam-check) بيشتغل على الأسئلة اللي فيها أرقام بس.
 * على أوراق الوزارة الحقيقية — أكمل، صح/خطأ، مصطلح، إعراب — الفحص ده ما
 * بيشتغلش خالص، فالسؤال كان بيوصل للمدرس من غير أي فحص. الملف ده هو الفحص
 * اللي بيغطي الحالة دي: موديل تاني بيحل السؤال بنفسه ويقارن.
 *
 * شرطان لازم يتحققوا، وإلا الفحص ده بيصنع ثقة كدابة:
 *
 * ١) الاستقلال: الموديل بياخد نص السؤال والإجابة المطبوعة بس، مش خطوات حل
 *    المولّد، عشان مايمشيش على نفس تفكيره. وبيحل الأول في حقل my_answer قبل
 *    ما يقارن.
 *
 * ٢) إنه يقدر يفشل: أي موديل بيتحط هنا لازم يعدّي اختبار المعايرة في
 *    scripts/bench/verifier-calibration.ts، وفيه سؤال معروف غلطه. اتجرب
 *    فعليًا: gemini-3.5-flash-lite وافق على إجابة غلط (1.83 بدل 1.99) وقال
 *    عليها صح، فمينفعش يبقى فاحص. اللي عدّى الاختبار: gemini-3-flash و
 *    gemini-3.1-flash-lite.
 *
 * القاعدة: مفيش رد من الفاحص = «متحققش»، مش «صح». الفشل بيتقفل، ما بيفتحش.
 * كل نداء فحص (سؤال أو دفعة) بيعدّ على سقف الإنفاق العالمي اليومي
 * (ai-global-cap)؛ بلوغ السقف بيرجع no_verdict زي عطل الحصة بالظبط.
 */
import { GoogleGenAI, Type } from "@google/genai";
import {
  assertAiGlobalDailyCap,
  isAiGlobalDailyCapError,
} from "@/lib/ai-global-cap";

/**
 * الحكم على سؤال.
 *
 * `unverifiable` حكم: الفاحص شاف السؤال وقال «ده مش من نوع أنا بفحصه»
 * (صح/خطأ، سؤال فاضي، حاجة محتاجة رسم).
 * `no_verdict` مش حكم: الفاحص ما ردش خالص (503، 429، مهلة، رد مقطوع).
 */
export type VerifyVerdict = "agree" | "disagree" | "unverifiable" | "no_verdict";

export interface VerifyResult {
  verdict: VerifyVerdict;
  /** جملة واحدة تتحط في ملاحظة السؤال، بالعربي المصري للمدرس. */
  note: string;
  /** إجابة الفاحص نفسه، للتشخيص ومقارنة النسخ. */
  solver_answer: string;
}

/**
 * سؤال صح/خطأ: إجابته حالتين بس، فموافقة الفاحص عليه معناها حظ بنسبة ٥٠٪
 * مش فحص. في اختبار الاتفاق الكاذب (scripts/bench/verifier-false-agreement.ts)
 * الفاحص رفض ٥ من ٦ إجابات غلط، والوحيد اللي وافق عليه كان سؤال صح/خطأ —
 * وهو نفس النوع اللي غلط فيه قبل كده على ورقة علم النفس. عشان كده الأسئلة
 * دي بتترجع «متحققش» بدل «متحقق»، لحد ما يبقى فيه فحص بيشتغل عليها فعلًا.
 */
export function isBinaryQuestion(question: VerifiableQuestion): boolean {
  const bare = question.answer.replace(/[.\s"«»]/g, "").trim();
  if (/^(صح|خطأ|خطا|صواب|true|false|نعم|لا)$/.test(bare)) return true;
  const text = question.text.replace(/\s+/g, " ");
  return /صح.*(أو|ام|أم).*خطأ/.test(text) || (/ضع علامة/.test(text) && /(صح|خطأ)/.test(text));
}

export interface VerifiableQuestion {
  text: string;
  answer: string;
}

const DEFAULT_VERIFIER_MODEL = "gemini-3.1-flash-lite";

function verifierModel(): string {
  const env = (process.env.VERIFIER_MODEL ?? "").trim();
  return env || DEFAULT_VERIFIER_MODEL;
}

const VERIFIER_INSTRUCTIONS = `أنت فاحص مستقل لسؤال امتحان مصري ولّده نظام تاني. مهمتك إنك تحكم على السؤال، مش تأكيد صحته.

الترتيب إلزامي:
١) اقرأ نص السؤال لوحده، وحدد المطلوب بالظبط.
٢) حل السؤال من أول وجديد بنفسك، من غير أي مساعدة من بره. اكتب حلّك في my_answer.
٣) لو السؤال حسابي، حط قيمتك الرقمية النهائية في my_number (رقم بس، من غير وحدة، وبالوحدة اللي في السؤال)، وحط قيمة الإجابة المطبوعة في printed_number.
٤) قارن الرقمين كأرقام. متحاولش تبرر تقارب: 1.83 مش 1.99، حتى لو الفرق بسيط. لو الفرق أكتر من 1% خلي printed_matches = "no".

قواعد الحكم:
- printed_matches = "no" لو حلّك بيختلف عن الإجابة المطبوعة في القيمة أو المعنى.
- printed_matches = "yes" لو بيطابقوها.
- printed_matches = "unclear" لو السؤال ناقص معطى أو محتاج رسم/جدول مش موجود أو غامض. متخمّنش.
- اختلاف الصياغة مش اختلاف إجابة: «الأوم» و«أوم» واحد، و«2 أمبير» و«2A» واحد.
- لو السؤال فيه أكتر من فرع، لازم كل الفروع تكون صح، وإلا "no".
- لو السؤال مش حسابي (تعريف، مصطلح، صح/خطأ، إعراب، بلاغة، فهم)، احكم من المنهج المصري.
- ممنوع تقول "yes" عشان الإجابة شكلها منطقي؛ لازم تكون حلّيتها بنفسك وانت بتكتب my_answer الأول.

رجّع JSON بس: {"my_answer":"...","my_number":رقم أو null,"printed_number":رقم أو null,"printed_matches":"yes|no|unclear","note":"جملة واحدة بالعربي المصري تقول السبب"}`;

const VERIFIER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    my_answer: { type: Type.STRING },
    my_number: { type: Type.NUMBER, nullable: true },
    printed_number: { type: Type.NUMBER, nullable: true },
    printed_matches: { type: Type.STRING },
    note: { type: Type.STRING },
  },
  required: ["my_answer", "printed_matches", "note"],
};

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("متغير البيئة GEMINI_API_KEY غير مضبوط.");
  client = new GoogleGenAI({ apiKey });
  return client;
}

/**
 * يفحص سؤال واحد. أي عطل (شبكة، حصة، رد مش مفهوم) بيرجع «متحققش» — مش «صح».
 */
export async function verifyQuestionSemantically(
  question: VerifiableQuestion,
  context: { subject?: string } = {}
): Promise<VerifyResult> {
  const noVerdict = (note: string): VerifyResult => ({
    verdict: "no_verdict",
    note,
    solver_answer: "",
  });

  const unverifiable = (note: string): VerifyResult => ({
    verdict: "unverifiable",
    note,
    solver_answer: "",
  });

  if (!question.text.trim() || !question.answer.trim()) {
    return unverifiable("السؤال أو إجابته فاضية، مفيش حاجة تتحقق.");
  }

  if (isBinaryQuestion(question)) {
    return unverifiable("سؤال صح/خطأ: الفحص المستقل مش بيقدر يفرّق فيه، فراجعه بنفسك.");
  }

  const prompt = [
    context.subject ? `المادة: ${context.subject}.` : "",
    `نص السؤال:\n${question.text}`,
    `الإجابة المطبوعة:\n${question.answer}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    await assertAiGlobalDailyCap("exam_verifier");
    const response = await getClient().models.generateContent({
      model: verifierModel(),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction: VERIFIER_INSTRUCTIONS,
        responseMimeType: "application/json",
        responseSchema: VERIFIER_SCHEMA,
        temperature: 0.1,
        maxOutputTokens: 2048,
      },
    });

    const text = response.text ?? "";
    const parsed = JSON.parse(text) as {
      my_answer?: string;
      my_number?: number | null;
      printed_number?: number | null;
      printed_matches?: string;
      note?: string;
    };

    // الحكم على الأرقام بيتحسب في الكود مش بكلام الموديل: الموديل بيميل
    // يوافق على إجابة غلط ويقول «قريبة»، فالمقارنة الرقمية هي اللي بتحكم.
    const mine = typeof parsed.my_number === "number" ? parsed.my_number : null;
    const printed = typeof parsed.printed_number === "number" ? parsed.printed_number : null;
    let verdict: VerifyVerdict;
    let note = (parsed.note ?? "").trim();

    if (mine !== null && printed !== null) {
      const diff = Math.abs(mine - printed);
      const scale = Math.max(Math.abs(mine), Math.abs(printed), 1e-9);
      const same = diff / scale <= 0.01;
      verdict = same ? "agree" : "disagree";
      if (!same) {
        note = `الفحص المستقل طلع ${mine} والإجابة المطبوعة ${printed}. ${note}`.trim();
      }
    } else if (parsed.printed_matches === "yes") {
      verdict = "agree";
    } else if (parsed.printed_matches === "no") {
      verdict = "disagree";
    } else {
      verdict = "unverifiable";
    }

    return {
      verdict,
      note,
      solver_answer: (parsed.my_answer ?? "").trim(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[exam-verifier] فشل الفحص المستقل: ${message}`);
    if (isAiGlobalDailyCapError(error)) return noVerdict(message);
    return noVerdict("الفحص المستقل ما اشتغلش دلوقتي، فالسؤال مش متطبع. جرّب تاني.");
  }
}

/**
 * يفحص مجموعة أسئلة في نداءات مجمّعة.
 *
 * السبب إن النداء الواحد لكل سؤال مش قابل للتشغيل على الحصة المجانية: الحد
 * 15 طلب في الدقيقة للموديل الواحد (اتقاس فعليًا)، وأي ورقة فيها 30 سؤال
 * بتستهلك الحصة كلها لوحدها. التجميع بيقلّل النداءات 6 أضعاف.
 *
 * الاستقلال محفوظ: كل سؤال بيتحل لوحده جوه النداء، ومفيش سؤال بيشوف إجابة
 * سؤال تاني.
 */
const BATCH_SIZE = 6;

const BATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          idx: { type: Type.INTEGER },
          my_answer: { type: Type.STRING },
          my_number: { type: Type.NUMBER, nullable: true },
          printed_number: { type: Type.NUMBER, nullable: true },
          printed_matches: { type: Type.STRING },
          note: { type: Type.STRING },
        },
        required: ["idx", "my_answer", "printed_matches", "note"],
      },
    },
  },
  required: ["items"],
};

function decide(parsed: {
  my_number?: number | null;
  printed_number?: number | null;
  printed_matches?: string;
  my_answer?: string;
  note?: string;
}): VerifyResult {
  const mine = typeof parsed.my_number === "number" ? parsed.my_number : null;
  const printed = typeof parsed.printed_number === "number" ? parsed.printed_number : null;
  let note = (parsed.note ?? "").trim();
  let verdict: VerifyVerdict;

  if (mine !== null && printed !== null) {
    const diff = Math.abs(mine - printed);
    const scale = Math.max(Math.abs(mine), Math.abs(printed), 1e-9);
    const same = diff / scale <= 0.01;
    verdict = same ? "agree" : "disagree";
    if (!same) note = `الفحص المستقل طلع ${mine} والإجابة المطبوعة ${printed}. ${note}`.trim();
  } else if (parsed.printed_matches === "yes") {
    verdict = "agree";
  } else if (parsed.printed_matches === "no") {
    verdict = "disagree";
  } else {
    verdict = "unverifiable";
  }

  return { verdict, note, solver_answer: (parsed.my_answer ?? "").trim() };
}

/** الفاحص ما ردش خالص: صف مش متحقق، ومش حكم إن السؤال مفهومي. */
const NO_VERDICT = (note: string): VerifyResult => ({ verdict: "no_verdict", note, solver_answer: "" });

async function verifyBatch(
  questions: VerifiableQuestion[],
  context: { subject?: string }
): Promise<VerifyResult[]> {
  const prompt = [
    context.subject ? `المادة: ${context.subject}.` : "",
    "لكل سؤال تحت: حلّه بنفسك الأول، وبعدين قارن بالإجابة المطبوعة بتاعته. متخلطش بين الأسئلة.",
    ...questions.map(
      (q, i) => `### سؤال ${i + 1}\nنص السؤال:\n${q.text}\n\nالإجابة المطبوعة:\n${q.answer}`
    ),
  ]
    .filter(Boolean)
    .join("\n\n");

  // عدّ السقف مرة واحدة للدفعة كلها، قبل محاولات إعادة الحصة: إعادة
  // المحاولة على 429 مش نداء منطقي جديد. بلوغ السقف = no_verdict للكل.
  try {
    await assertAiGlobalDailyCap("exam_verifier_batch");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return questions.map(() => NO_VERDICT(message));
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await getClient().models.generateContent({
        model: verifierModel(),
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          systemInstruction: `${VERIFIER_INSTRUCTIONS}\n\nلو فيه أكتر من سؤال، رجّع {"items":[{idx, my_answer, my_number, printed_number, printed_matches, note}]} بنفس ترتيب الأسئلة، وعدد العناصر يساوي عدد الأسئلة بالظبط.`,
          responseMimeType: "application/json",
          responseSchema: BATCH_SCHEMA,
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      });
      const parsed = JSON.parse(response.text ?? "") as { items?: Array<Record<string, unknown>> };
      const items = parsed.items ?? [];
      return questions.map((_, i) => {
        const item = items[i] as Parameters<typeof decide>[0] | undefined;
        if (!item) return NO_VERDICT("الفحص المستقل ما رجعش حكم على السؤال ده.");
        return decide(item);
      });
    } catch (error) {
      // أخطاء الـSDK بتيجي كأوبجكت مش Error، فـString(error) بيطلع [object Object]
      // وبيخفي إن السبب 429 — وده اللي خلّى إعادة المحاولة ما بتشتغلش.
      const message =
        error instanceof Error ? error.message : (() => { try { return JSON.stringify(error); } catch { return String(error); } })();
      const rateLimited =
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("quota");
      if (rateLimited && attempt < 2) {
        // الحصة المجانية 15 طلب في الدقيقة: نستنى بدل ما نعلّم كل سؤال «متحققش».
        await new Promise((resolve) => setTimeout(resolve, 20000));
        continue;
      }
      console.warn(`[exam-verifier] فشل الفحص المستقل: ${message.slice(0, 200)}`);
      return questions.map(() => NO_VERDICT("الفحص المستقل ما اشتغلش دلوقتي، فالسؤال مش متطبع. جرّب تاني."));
    }
  }
  return questions.map(() => NO_VERDICT("الفحص المستقل ما اشتغلش دلوقتي، فالسؤال مش متطبع. جرّب تاني."));
}

/**
 * يفحص مجموعة أسئلة بالتوازي المحدود، في نداءات مجمّعة. بيرجع مصفوفة بنفس الترتيب.
 */
export async function verifyQuestionsSemantically(
  questions: VerifiableQuestion[],
  context: { subject?: string; concurrency?: number } = {}
): Promise<VerifyResult[]> {
  if (questions.length === 0) return [];
  const chunks: Array<{ start: number; items: VerifiableQuestion[] }> = [];
  for (let i = 0; i < questions.length; i += BATCH_SIZE) {
    chunks.push({ start: i, items: questions.slice(i, i + BATCH_SIZE) });
  }

  const limit = Math.max(1, Math.min(context.concurrency ?? 2, 4));
  const results: VerifyResult[] = new Array(questions.length);
  let next = 0;

  async function worker() {
    while (next < chunks.length) {
      const chunk = chunks[next++];
      const verdicts = await verifyBatch(chunk.items, { subject: context.subject });
      verdicts.forEach((verdict, i) => {
        results[chunk.start + i] = verdict;
      });
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, chunks.length) }, worker));
  return results;
}
