/**
 * سطر الفحص الحسابي اللي بيتعرض تحت النموذج في مولّد الامتحانات.
 *
 * الفحص بيدور على خطوات حل يحلها ويتحقق منها. امتحان مفيهوش خطوات حل
 * (زي ورقة أسئلة بس) مش بيتفحص، والسطر بيقول كده بصراحة بدل ما يعرض
 * «0 عدّى» اللي المدرس بيقراها «فشل» ويتعلم يتجاهل السطر كله.
 *
 * الأرقام لاتينية زي باقي البرنامج، والعدد بيطابق معدوده زي ما بيتكتب في
 * ورقة بيقراها مدرس: «سؤال واحد»، «سؤالان»، «6 أسئلة»، «18 سؤالًا».
 */
export interface ExamCheckStatsLike {
  checked: number;
  passed: number;
  regenerated: number;
  filtered: number;
  unchecked: number;
  /** أسئلة شرح مفيهاش أرقام تتفحص. بتتقال لوحدها، مش بتتحسب «عدّى». */
  conceptual?: number;
  /**
   * أسئلة اتحلّت تاني بفحص مستقل (exam-verifier) وطابقت. دي غير «عدّى»:
   * «عدّى» معناها الفحص الحسابي شاف أرقام ووافق، و«متحقق» معناها موديل تاني
   * حل السؤال من نفسه وطلع نفس الإجابة.
   */
  verified?: number;
}

const LATIN = "ar-EG-u-nu-latn";

function num(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat(LATIN, { maximumFractionDigits: 0 }).format(value);
}

/**
 * يختار صيغة العدد حسب قواعد العربية: صفر مفرد، واحد «واحد»، اثنان مثنى،
 * من 3 لـ10 جمع قلة، و11 وأكتر مفرد منصوب.
 */
function counted(
  n: number,
  forms: { one: string; two: string; few: string; many: string; zero: string }
): string {
  if (n === 0) return `0 ${forms.zero}`;
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (n <= 10) return `${num(n)} ${forms.few}`;
  return `${num(n)} ${forms.many}`;
}

/**
 * الأرقام من حالة كل سؤال نفسه، مش من عدادات بتتحرك لوحدها: السطر لازم
 * يطابق الشارات اللي المدرس شايفها على الأسئلة، وإلا بيقول «كله عدّى»
 * وفيه سؤال معلّم «مش متحقق حسابيًا».
 */
export function statsFromQuestions(
  questions: Array<{ check_status?: string }>,
  regenerated = 0
): ExamCheckStatsLike {
  return {
    checked: questions.length,
    passed: questions.filter((question) => question.check_status === "ok").length,
    regenerated,
    filtered: questions.filter((question) => question.check_status === "needs_review").length,
    unchecked: questions.filter((question) => question.check_status === "unchecked").length,
    conceptual: questions.filter((question) => question.check_status === "conceptual").length,
    verified: questions.filter((question) => question.check_status === "verified").length,
  };
}

export function formatExamCheckLine(stats: ExamCheckStatsLike): string {
  // المجموع من نفس الأرقام اللي بتتعرض: عدّى + راجع + مستبعد، مفيش رقم بيعد
  // حاجة تانية فالسطر ما يتناقضش مع الشارات اللي على الأسئلة.
  const conceptual = stats.conceptual ?? 0;
  const verified = stats.verified ?? 0;
  const total = stats.passed + conceptual + verified + stats.unchecked + stats.filtered;
  if (total === 0) {
    return "الفحص الحسابي مش بيتطبق على الامتحان ده: مفيهوش خطوات حل";
  }

  const questions = counted(total, {
    zero: "سؤال",
    one: "سؤال واحد",
    two: "سؤالان",
    few: "أسئلة",
    many: "سؤالًا",
  });

  // «عدّى» معناها إن الفحص شاف أرقام ووافق عليها. السؤال اللي مفيهوش حسابات
  // ما اتفحصش خالص، فبيتكتب «من غير فحص» مش «شرح»: المدرس بيقرا «شرح» على
  // إنها تصنيف عادي ويطبع، والصح إنه يشوف إن السؤال ده محدش فحصه.
  const parts = [questions];
  if (stats.passed > 0) parts.push(`${num(stats.passed)} عدّى`);
  // «متحقق» مش «عدّى»: الفحص المستقل حل السؤال بنفسه، مش الفحص الحسابي.
  if (verified > 0) parts.push(`${num(verified)} متحقق`);

  if (conceptual > 0) parts.push(`${num(conceptual)} من غير فحص`);

  // الأسئلة اللي الفحص الحسابي ما قدرش يتحقق منها بتتقال صريح: «راجع»،
  // وإلا السطر بيتقري «كله عدّى» وفيه سؤال معلّم إنه محتاج مراجعة.
  if (stats.unchecked > 0) parts.push(`${num(stats.unchecked)} راجع`);

  // إعادة التوليد مش بتتكتب وهي صفر: سطر فيه أصفار المدرس بيتعلم يتجاهله.
  if (stats.regenerated > 0) {
    parts.push(
      counted(stats.regenerated, {
        zero: "اتولد تاني",
        one: "1 اتولد تاني",
        two: "2 اتولد",
        few: "اتولدوا تاني",
        many: "اتولدوا تاني",
      })
    );
  }

  parts.push(`${num(stats.filtered)} مستبعد`);

  return `الفحص الحسابي — ${parts.join("، ")}`;
}
