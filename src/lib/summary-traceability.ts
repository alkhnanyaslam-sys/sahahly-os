/**
 * تتبّع نقاط الملخص إلى نص الورقة.
 *
 * المشكلة اللي بيعالجها: الملخص بيتولّد من ورقة واحدة، لكنه بيكتب كلام عن
 * المادة كلها. الطالب بيقراه على إنه ملخص الورقة، ومش قادر يفرّق. الفحص ده
 * مش بيسأل «الكلام صح؟» — بيسأل «فين النص اللي الكلام ده جاي منه؟». النقطة
 * اللي مش لاقية مقطع في الورقة بتتشال أو بتتعلّم، مش بتعدّي بصمت.
 *
 * المقاس حتمي (كلمات معنوية مشتركة)، مش رأي موديل: عشان الحكم يبقى قابل
 * لإعادة التشغيل وللمراجعة، ولأن الموديل اللي بيكتب الملخص هو نفسه اللي
 * هيحكم عليه.
 */

export interface TraceResult {
  point: string;
  /**
   * الفحص ينفع أصلًا؟ الملخص العربي على ورقة إنجليزية مش مشكلة في الملخص،
   * والمقارنة اللفظية مش قادرة تحكم عليها. الحالة دي بتتعلّم «مش قابلة
   * للفحص» مش «مش لاقية أصل» — الاتنين مش زي بعض.
   */
  checkable: boolean;
  /** المقطع اللي النقطة جاية منه، أو null لو مفيش. */
  passage: string | null;
  /** نسبة الكلمات المعنوية المشتركة مع أفضل مقطع. */
  score: number;
  /** النقطة ليها أصل في الورقة؟ */
  traced: boolean;
  /**
   * traced: مقطع واحد بيغطي النقطة.
   * uncertain: تغطية جزئية — الفحص اللفظي مش قادر يحكم، والنقطة محتاجة
   *   تأكيد بموديل أو مراجعة بشر، مش شطب ولا عدّي بصمت.
   * dropped: مفيش أي مقطع قريب.
   */
  band: "traced" | "uncertain" | "dropped";
}

/** أقل نسبة نقبلها عشان نقول إن النقطة ليها أصل في نص الورقة. */
const MIN_SCORE = 0.45;
/** تحت الرقم ده مفيش أي صلة نصية: النقطة مش من الورقة. */
const DROP_SCORE = 0.2;
/** أقل عدد كلمات معنوية مشتركة مع المقطع. */
const MIN_SHARED_WORDS = 2;

const STOPWORDS = new Set(
  `من في على عن الى إلى مع هذا هذه ذلك تلك التي الذي الذين ما ماذا كيف لماذا متى اين أين هل ثم او أو و كما قد كان كانت يكون تكون هو هي هم انا أنا انت أنت نحن كل بعض غير بين عند لدى بعد قبل حتى لو لكن إذا اذا اي أي ايضا أيضا جدا جدًا بها به لهم لها له فيه فيها منه منها عليه عليها اللي اللى كده كذلك وفق وفقا وفقاً طبقا طبقاً بي بتشمل يشمل تعتمد يعتمد تتميز يتميز`.split(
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

/** يقسّم النص لمقاطع (جمل/أجزاء) عشان كل نقطة تلاقي أصلها بالتحديد. */
export function splitPassages(sourceText: string): string[] {
  return (sourceText ?? "")
    .split(/[\n.؟?!؛]+|(?:\s[-–—]\s)/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

const LATIN_WORD = /[A-Za-z]{3,}/;

function sourceIsLatin(sourceText: string): boolean {
  const latin = (sourceText.match(/[A-Za-z]{3,}/g) ?? []).length;
  const arabic = (sourceText.match(/[\u0621-\u064A]{3,}/g) ?? []).length;
  return latin > arabic;
}

export function traceSummaryPoints(points: string[], sourceText: string): TraceResult[] {
  const passages = splitPassages(sourceText);
  const passageWords = passages.map((p) => new Set(contentWords(p)));
  const latinSource = sourceIsLatin(sourceText);

  return points.map((point) => {
    // تعريف من كلمة واحدة («الفرقان:») بيتقاس بالكلمة نفسها، وباقي النقاط
    // بنصها الكامل. أقل عدد كلمات مشتركة بيتنزّل لواحد لما النقطة قصيرة،
    // وإلا التعريف المختصر بيتشال وهو صح.
    const words = [...new Set(contentWords(point))];
    const checkable = !(latinSource && !LATIN_WORD.test(point));
    if (!checkable) {
      return { point, passage: null, score: 0, traced: false, band: "uncertain", checkable: false };
    }
    const minShared = words.length <= 3 ? 1 : MIN_SHARED_WORDS;
    let best: { passage: string; score: number; shared: number } = { passage: "", score: 0, shared: 0 };
    for (let i = 0; i < passages.length; i += 1) {
      const set = passageWords[i];
      let shared = 0;
      for (const w of words) if (set.has(w)) shared += 1;
      const score = words.length ? shared / words.length : 0;
      if (score > best.score) best = { passage: passages[i], score, shared };
    }
    const traced = best.score >= MIN_SCORE && best.shared >= minShared;
    const band: "traced" | "uncertain" | "dropped" = traced
      ? "traced"
      : best.score >= DROP_SCORE
        ? "uncertain"
        : "dropped";
    return {
      point,
      passage: traced ? best.passage : null,
      score: Number(best.score.toFixed(2)),
      traced,
      band,
      checkable: true,
    };
  });
}
