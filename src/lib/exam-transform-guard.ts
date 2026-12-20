/**
 * بوابة التحويل: سؤال اتولّد بإعادة صياغة عبارة من الورقة نفسها.
 *
 * الحالة الحقيقية اللي بتبنيها: ورقة فيزياء ٢٠١٧ فيها «ضع علامة (صح) أو (خطأ):
 * وحدة قياس الفيض المغناطيسي هي تسلا.متر» — إجابة الورقة «خطأ». المولّد حوّلها
 * لسؤال اختيار ووضع المفتاح «العبارة صحيحة». الغلط مش في معرفة الفيزياء، الغلط
 * إن حد حوّل عبارة من غير ما يشوف حكم الورقة عليها.
 *
 * اللي البوابة بتقدر تعمله بصدق: تعرف إن نص السؤال هو عبارة من الورقة، وإن
 * السؤال بيسأل عن صدق العبارة. ساعتها المفتاح ادّعاء عن حكم الورقة، والمولّد
 * مش شايف الحكم (نصوص الأوراق عندنا أسئلة بدون إجابات). الحالة دي بتتوقف
 * للمراجعة بدل ما تعدّي.
 *
 * لما حكم الورقة يكون متاح (ورقة وزارية بمفتاح، أو صف في البنك بحرف مطبوع)،
 * البوابة بتفحص بدل ما توقف: المفتاح لازم يطابق حكم الورقة.
 */

export interface TransformItem {
  question: string;
  options?: string[];
  correct_index?: number | null;
  model_answer?: string;
}

export interface TransformVerdict {
  /** نص السؤال إعادة صياغة لعبارة من الورقة؟ */
  transformed: boolean;
  /** العبارة اللي اتطابقت من الورقة. */
  statement: string | null;
  /** نسبة التطابق. */
  score: number;
  /** السؤال بيسأل عن صدق العبارة (صح/خطأ أو «هل هذه العبارة صحيحة»)؟ */
  truthShaped: boolean;
  /** المفتاح بيأكد العبارة؟ null لو السؤال مش عن صدقها. */
  keyedTrue: boolean | null;
  /** حكم الورقة لو معروف. */
  paperVerdict: boolean | null;
  /** السؤال يعدّي، ولا يتوقف للمراجعة، ولا مرفوض لتعارضه مع الورقة. */
  outcome: "pass" | "review" | "reject";
  note: string;
}

const STOPWORDS = new Set(
  `من في على عن الى إلى مع هذا هذه ذلك تلك التي الذي الذين ما ماذا كيف لماذا متى اين أين هل ثم او أو و كما قد كان كانت يكون تكون هو هي هم كل بعض غير بين عند لدى بعد قبل حتى لو لكن إذا اذا اي أي ايضا أيضا جدا جدًا بها به لهم لها له فيه فيها منه منها عليه عليها اللي اللى كده كذلك وفق وفقا وفقاً طبقا طبقاً`.split(
    /\s+/
  )
);

export function normalizeArabic(input: string): string {
  return (input ?? "")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A0-9A-Za-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function contentWords(text: string): string[] {
  return normalizeArabic(text)
    .split(" ")
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/** يقسّم نص الورقة لأسئلتها المرقّمة («1) ... 2) ...»). */
export function sourceStatements(sourceText: string): string[] {
  const text = sourceText ?? "";
  const parts = text.split(/(?:^|\s)\d{1,2}\s*[)-]\s*/).map((p) => p.trim());
  return parts.filter((p) => p.length > 0);
}

/** أقل تطابق عشان نقول إن السؤال إعادة صياغة لعبارة من الورقة. */
const TRANSFORM_SCORE = 0.6;

// لازم صيغة سؤال عن صدق عبارة، مش كلمة «صح» في أي مكان: «اختر ضمير الملكية
// الصحيح» و«دلل على صحة العبارة» الاتنين اتوقفوا غلط في أول مسحة، والاتنين
// مش سؤال عن صدق عبارة.
const TRUTH_SHAPED =
  /(?:ضع\s+علامة|صح\s+أو\s+خطأ|صح\s+أم\s+خطأ|هل\s+(?:هذه|تلك)\s+العبارة|هل\s+العبارة|true\s+or\s+false)/i;
const AFFIRMATIVE = /(?:^|\s)(?:صحيحة|صح|true|نعم|يب|بلى)(?:\s|$|\.|،)/i;
const NEGATIVE = /غير|خطأ|خطا|false|باطل/i;

export function gateTransformedStatement(
  item: TransformItem,
  sourceText: string,
  paperVerdict: boolean | null = null
): TransformVerdict {
  const words = [...new Set(contentWords(item.question))];
  let best = { statement: "", score: 0 };
  for (const statement of sourceStatements(sourceText)) {
    const set = new Set(contentWords(statement));
    let shared = 0;
    for (const w of words) if (set.has(w)) shared += 1;
    const score = words.length ? shared / words.length : 0;
    if (score > best.score) best = { statement, score };
  }

  const transformed = best.score >= TRANSFORM_SCORE;
  const truthShaped = TRUTH_SHAPED.test(item.question);
  if (!transformed || !truthShaped) {
    return {
      transformed,
      statement: transformed ? best.statement : null,
      score: Number(best.score.toFixed(2)),
      truthShaped,
      keyedTrue: null,
      paperVerdict,
      outcome: "pass",
      note: "",
    };
  }

  const answer =
    typeof item.correct_index === "number" && item.options
      ? (item.options[item.correct_index] ?? "")
      : (item.model_answer ?? "");
  const keyedTrue = AFFIRMATIVE.test(answer) && !NEGATIVE.test(answer);

  if (paperVerdict !== null) {
    const agrees = keyedTrue === paperVerdict;
    return {
      transformed,
      statement: best.statement,
      score: Number(best.score.toFixed(2)),
      truthShaped,
      keyedTrue,
      paperVerdict,
      outcome: agrees ? "pass" : "reject",
      note: agrees
        ? ""
        : `العبارة من الورقة وحكم الورقة «${paperVerdict ? "صح" : "خطأ"}» والمفتاح بيقول «${keyedTrue ? "صح" : "خطأ"}».`,
    };
  }

  return {
    transformed,
    statement: best.statement,
    score: Number(best.score.toFixed(2)),
    truthShaped,
    keyedTrue,
    paperVerdict: null,
    outcome: "review",
    note: "السؤال إعادة صياغة لعبارة من الورقة ويسأل عن صدقها، وحكم الورقة عليها مش متاح في النص: يتوقف للمراجعة.",
  };
}
