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
 */
import { GoogleGenAI, Type } from "@google/genai";

export type VerifyVerdict = "agree" | "disagree" | "unverifiable";

export interface VerifyResult {
  verdict: VerifyVerdict;
  /** جملة واحدة تتحط في ملاحظة السؤال، بالعربي المصري للمدرس. */
  note: string;
  /** إجابة الفاحص نفسه، للتشخيص ومقارنة النسخ. */
  solver_answer: string;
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
  const unverifiable = (note: string): VerifyResult => ({
    verdict: "unverifiable",
    note,
    solver_answer: "",
  });

  if (!question.text.trim() || !question.answer.trim()) {
    return unverifiable("السؤال أو إجابته فاضية، مفيش حاجة تتحقق.");
  }

  const prompt = [
    context.subject ? `المادة: ${context.subject}.` : "",
    `نص السؤال:\n${question.text}`,
    `الإجابة المطبوعة:\n${question.answer}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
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
    return unverifiable("الفحص المستقل مش اشتغل دلوقتي، فالسؤال ده متحققش.");
  }
}

/**
 * يفحص مجموعة أسئلة بالتوازي المحدود. بيرجع مصفوفة بنفس الترتيب.
 */
export async function verifyQuestionsSemantically(
  questions: VerifiableQuestion[],
  context: { subject?: string; concurrency?: number } = {}
): Promise<VerifyResult[]> {
  const limit = Math.max(1, Math.min(context.concurrency ?? 4, 8));
  const results: VerifyResult[] = new Array(questions.length);
  let next = 0;

  async function worker() {
    while (next < questions.length) {
      const index = next++;
      results[index] = await verifyQuestionSemantically(questions[index], { subject: context.subject });
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, questions.length) }, worker));
  return results;
}
