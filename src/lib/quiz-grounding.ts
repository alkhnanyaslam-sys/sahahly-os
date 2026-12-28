/**
 * بوابة المصدر لأسئلة الكويز: السؤال اللي مش من المادة اللي الطالب رفعها ما يتعرضش.
 *
 * السبب: في قياس ٦ أوراق وزارية (٢٤ سؤال)، ولا سؤال واحد كان متغطي في النص
 * اللي اتولّد منه. ورقة دراسات اجتماعية مصرية عن الزراعة طلعت منها أسئلة عن
 * تعداد السعودية ٢٠٢٢، وورقة كيمياء عن الأوربيتالات طلعت منها أسئلة عن تعريف
 * المول. البرومبت بيقول «الأسئلة كلها من النص المرفق فقط»، والموديل بيعمل
 * عكسه، ومفيش حاجة في المنتج بتفحص كده: quiz-verify بيفحص صحة مفتاح الإجابة
 * بس، والأسئلة دي مفاتيحها صح.
 *
 * الفحص على مرحلتين:
 * ١) تغطية لفظية (من غير أي نداء موديل): نسبة كلمات السؤال المعنوية الموجودة
 *    في المصدر. لو قليلة جدًا، السؤال مش من المصدر — الحكم ده رخيص وبيوفّر
 *    الحصة (الحد ١٥ طلب في الدقيقة).
 * ٢) نداء موديل مجمّع للحالات اللي في المنطقة الرمادية.
 *
 * الفشل بيتقفل: لو الفحص ما اشتغلش، السؤال بيتعلّم «مش من المادة» ومش بيتعرض
 * على إنه متحقق.
 */
import { GoogleGenAI, Type } from "@google/genai";
import { assertAiGlobalDailyCap } from "@/lib/ai-global-cap";

/**
 * الشكل المشترك للسؤال في بوابة المصدر. المسار بيسمّي الحقل question،
 * والفحص بيسمّيه text؛ النوع بيقبل الاتنين عشان إعادة التسمية في أي ناحية
 * ما تكسرش الفحص بصمت.
 */
export interface GroundingQuestion {
  number: number;
  text?: string;
  question?: string;
}

function questionText(q: GroundingQuestion): string {
  return (q.text ?? q.question ?? "").trim();
}

export interface GroundingResult {
  grounded: boolean;
  /** جملة واحدة تتحط جنب السؤال أو في اللوج. */
  reason: string;
  /** نسبة التغطية اللفظية، للتشخيص. */
  overlap: number;
}

const DEFAULT_MODEL = "gemini-3.1-flash-lite";
/** موديلات بديلة: الموديل الصغير بيرجع 503 «ضغط عالي» في وقت الذروة. */
const FALLBACK_MODELS = ["gemini-3.5-flash-lite"];
const BATCH = 6;
/** أقل تغطية لفظية نقبلها قبل ما نسأل الموديل أصلًا. */
const MIN_OVERLAP = 0.3;
/** عدد الكلمات المعنوية اللي تحتيه الحكم اللفظي مش موثوق. */
const MIN_CONTENT_WORDS = 4;

const ARABIC_STOPWORDS = new Set(
  `من في على عن الى إلى مع هذا هذه ذلك تلك التي الذي الذين ما ماذا كيف لماذا متى اين أين هل ثم او أو و كما قد كان كانت يكون تكون هو هي هم انا أنا انت أنت نحن كل بعض غير بين عند لدى بعد قبل حتى لو لكن إذا اذا اي أي ايضا أيضا جدا جدًا بها به لهم لها له فيه فيها منه منها عليه عليها اللي اللى كده كذلك وفق وفقا وفقاً طبقا طبقاً`.split(
    /\s+/
  )
);

/** توحيد الهمزات والتاء المربوطة والألف المقصورة والتشكيل قبل المقارنة. */
export function normalizeArabic(input: string): string {
  return input
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** جذع خفيف: بيشيل «ال» والسوابق واللواحق الشائعة عشان المطابقة تبقى معقولة. */
function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.startsWith("ال")) w = w.slice(2);
  for (const prefix of ["وال", "بال", "كال", "فال", "لل"]) {
    if (w.length > 5 && w.startsWith(prefix)) w = w.slice(prefix.length);
  }
  for (const suffix of ["ات", "ون", "ين", "ها", "هم", "هن", "كم", "نا", "ية", "يه"]) {
    if (w.length > 4 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  return w;
}

function contentWords(text: string): string[] {
  const normalized = normalizeArabic(text);
  const words = normalized.split(" ").filter((w) => w.length > 2 && !ARABIC_STOPWORDS.has(w));
  return Array.from(new Set(words.map(stem))).filter(Boolean);
}

/** نسبة كلمات السؤال المعنوية اللي موجودة في المصدر (٠ لـ ١). */
export function lexicalOverlap(questionText: string, sourceText: string): number {
  const qWords = contentWords(questionText);
  if (qWords.length === 0) return 1;
  const sourceStems = new Set(contentWords(sourceText));
  const hits = qWords.filter((w) => sourceStems.has(w)).length;
  return hits / qWords.length;
}

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("متغير البيئة GEMINI_API_KEY غير مضبوط.");
  client = new GoogleGenAI({ apiKey });
  return client;
}

const JUDGE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          idx: { type: Type.INTEGER },
          grounded: { type: Type.BOOLEAN },
          reason: { type: Type.STRING },
        },
        required: ["idx", "grounded", "reason"],
      },
    },
  },
  required: ["items"],
};

const JUDGE_INSTRUCTIONS = `أنت فاحص مصدر لأسئلة كويز مدرسية. عندك نص المادة اللي الطالب رفعه، وعندك أسئلة اتولدت منه.
لكل سؤال: هل الإجابة عليه مستندة على حاجة موجودة فعلًا في النص؟
- grounded=true لو النص فيه المعلومة اللي السؤال بيسأل عنها (بالصياغة أو بالمعنى).
- grounded=false لو المعلومة مش في النص، حتى لو السؤال صح علميًا أو مهم للمادة.
- المعلومة العامة المشهورة مش «من النص» إلا لو النص ذكرها.
رجّع JSON فقط: {"items":[{"idx":<رقم السؤال زي ما هو>,"grounded":true/false,"reason":"سطر واحد"}]}`;

async function judgeBatch(
  questions: GroundingQuestion[],
  sourceText: string
): Promise<GroundingResult[]> {
  const prompt = [
    "نص المادة:",
    sourceText.slice(0, 6000),
    "",
    "الأسئلة:",
    ...questions.map((q, i) => `### سؤال ${i + 1}\n${questionText(q)}`),
  ].join("\n");

  const model = (process.env.GROUNDING_MODEL ?? "").trim() || DEFAULT_MODEL;

  // سقف الإنفاق العالمي اليومي: نداء منطقي لكل دفعة فحص مصدر. بلوغ
  // السقف = الفحص ما اشتغلش، فالأسئلة «مش متأكد إنها من المادة» زي أي
  // فشل فحص (الفشل بيتقفل)، من غير إنفاق.
  try {
    await assertAiGlobalDailyCap("quiz_grounding");
  } catch {
    return questions.map(() => ({
      grounded: false,
      reason: "فحص المصدر مش اشتغل دلوقتي، فالسؤال ده مش متأكد إنه من المادة.",
      overlap: 0,
    }));
  }

  // إعادة المحاولة على 429: الحصة المجانية 15 طلب في الدقيقة، والفشل العابر
  // مش معناه إن السؤال مش من المادة. من غير الإعادة، طالب بياخد «مش من
  // مادتك» وهو رافع مادته — غلط في الاتجاه اللي بيقلق الطالب.
  const chain = Array.from(new Set([model, ...FALLBACK_MODELS]));
  // دورتين على السلسلة: الأولى بلا انتظار (الموديل اللي مشغول بنعديه فورًا)،
  // والتانية بعد وقفة قصيرة. الانتظار الطويل جوه الطلب بيخلي الطالب يستنى
  // دقيقة عشان يعرف إن الفحص مشغول.
  for (let round = 0; round < 2; round += 1) {
  if (round > 0) await new Promise((resolve) => setTimeout(resolve, 3000));
  for (const candidate of chain) {
  {
    try {
      const response = await getClient().models.generateContent({
        model: candidate,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          systemInstruction: JUDGE_INSTRUCTIONS,
          responseMimeType: "application/json",
          responseSchema: JUDGE_SCHEMA,
          temperature: 0.1,
          maxOutputTokens: 2048,
        },
      });
      const parsed = JSON.parse(response.text ?? "") as {
        items?: Array<{ grounded?: boolean; reason?: string }>;
      };
      const items = parsed.items ?? [];
      return questions.map((_, i) => {
        const item = items[i];
        if (!item) return { grounded: false, reason: "الفحص ما رجعش حكم، فالسؤال مش متحقق من المادة.", overlap: 0 };
        return { grounded: item.grounded === true, reason: (item.reason ?? "").trim(), overlap: 0 };
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : (() => {
              try {
                return JSON.stringify(error);
              } catch {
                return String(error);
              }
            })();
      const transient =
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("quota") ||
        message.includes("503") ||
        message.includes("UNAVAILABLE") ||
        message.includes("high demand");
      console.warn(`[quiz-grounding] ${candidate} فشل فحص المصدر: ${message.slice(0, 160)}`);
      if (!transient) {
        // رد مش مفهوم مش عطل عابر: مفيش فايدة من موديل تاني.
        return questions.map(() => ({
          grounded: false,
          reason: "فحص المصدر مش اشتغل دلوقتي، فالسؤال ده مش متأكد إنه من المادة.",
          overlap: 0,
        }));
      }
      break;
    }
  }
  }
  }

  return questions.map(() => ({
    grounded: false,
    reason: "فحص المصدر مش اشتغل دلوقتي، فالسؤال ده مش متأكد إنه من المادة.",
    overlap: 0,
  }));
}

/**
 * يفحص مجموعة أسئلة كويز ضد نص المادة.
 * الترتيب: تغطية لفظية رخيصة أول، وبعدها نداء موديل مجمّع للحالات الرمادية.
 */
export async function checkQuizGrounding(
  questions: GroundingQuestion[],
  sourceText: string
): Promise<GroundingResult[]> {
  if (!sourceText.trim()) {
    // مفيش مصدر: النظام بيعرض الكويز على إنه من معرفة عامة، مش من المادة.
    return questions.map(() => ({ grounded: true, reason: "", overlap: 0 }));
  }

  const results: GroundingResult[] = questions.map((q) => ({
    grounded: true,
    reason: "",
    overlap: lexicalOverlap(questionText(q), sourceText),
  }));

  const uncertain: number[] = [];
  questions.forEach((q, i) => {
    const words = contentWords(questionText(q)).length;
    if (words >= MIN_CONTENT_WORDS && results[i].overlap < MIN_OVERLAP) {
      results[i] = {
        grounded: false,
        reason: "السؤال ده مش من نص المادة اللي رفعتها.",
        overlap: results[i].overlap,
      };
    } else {
      uncertain.push(i);
    }
  });

  for (let i = 0; i < uncertain.length; i += BATCH) {
    const slice = uncertain.slice(i, i + BATCH);
    const judged = await judgeBatch(slice.map((index) => questions[index]), sourceText);
    slice.forEach((index, j) => {
      results[index] = { ...judged[j], overlap: results[index].overlap };
    });
  }

  return results;
}
