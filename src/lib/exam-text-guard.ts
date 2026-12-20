/**
 * فحص كلام السؤال: بيمسك الكلمات اللي مش عربي سليم قبل ما السؤال يتطبع.
 *
 * السبب: في تجربة خمس تشغيلات على نفس الصفحة، الموديل كتب «المقاومة الأوروبية»
 * بدل «الأومية»، و«التبار» بدل «التيار»، و«ملف ححث ل عديم المقاومة»،
 * و«ترددده». المدرس بيشوف ده قبل أي حاجة تانية، والسؤال بيبقى غلط ومش قابل
 * للفحص في نفس الوقت.
 *
 * الفحص ده مش تصحيح تلقائي: بيوقف السؤال ويقول للمدرس الكلمة اللي فيها
 * مشكلة، لأن التصحيح التلقائي بيدّعي معرفة النية، واللي عايزه المدرس هو إنه
 * يشوف السؤال الغلط مش إنه يتصلح من وراه.
 */

/** أزواج الكلمات اللي اتشافت في التشغيلات، والصواب بتاعها. */
/**
 * «الأوروبية» لوحدها عربي سليم (الدول الأوروبية، التاريخ الأوروبي). اللي كان
 * غلط في التشغيلات هو «المقاومة الأوروبية» في سؤال فيزياء، لأن المقصود الأوم.
 * فالقاعدة بقت مربوطة بالكلمة اللي قبلها، مش بالكلمة لوحدها: على ورقة تاريخ
 * القاعدة القديمة كانت بتوقف أسئلة صحيحة وتقول للمدرس إن «الأوروبية» غلط،
 * والصح «الأومية» — وهي كلمة مش موجودة.
 */
const KNOWN_CONFUSIONS: Array<{ wrong: RegExp; right: string }> = [
  { wrong: /المقاومة\s+الأوروبية/g, right: "المقاومة الأومية" },
  { wrong: /المقاومة\s+الاوروبية/g, right: "المقاومة الأومية" },
  { wrong: /مقاومة\s+الأوروبية/g, right: "مقاومة أومية" },
  { wrong: /التبار/g, right: "التيار" },
  { wrong: /الطاقة الحثية/g, right: "المفاعلة الحثية" },
  { wrong: /ححث/g, right: "حث" },
  { wrong: /ترددده/g, right: "تردده" },
  { wrong: /زاویه/g, right: "زاوية" },
  { wrong: /الطاقة الحثية/g, right: "المفاعلة الحثية" },
];

/** حروف فارسية بتتسلل جوه كلام عربي: ي/ك/ه الفارسية. */
const PERSIAN_CHARS = /[\u06CC\u06A9\u06C1\u06D2]/;

/**
 * تكرار حرف تلات مرات أو أكتر: «ترددده». الحرف مرتين مش علامة كفاية في
 * العربي (مد، شد، كل)، والتلاتة تقريبًا مالهاش كلمة سليمة.
 */
const TRIPLE_LETTER = /([\u0621-\u064A])\1\1/;

export interface TextProblem {
  /** الكلمة أو العبارة اللي فيها المشكلة زي ما هي في النص. */
  found: string;
  /** الصواب لو معروف، أو وصف المشكلة. */
  note: string;
}


/**
 * خلط الحروف: رمز علمي بيتكتب بحرف عربي وسط حروف لاتينية، أو حرف لاتيني جوه
 * كلمة عربية. اتشافت في التشغيلات من نص نضيف مش من صورة: المصدر كتب
 * «الأوربيتالات d,f» والمولّد كتب «الأوربيتالات ف,f» — حرف d بقى ف.
 *
 * القاعدة مش قايمة على كلمات الفيزياء، فهي بتغطي الكيمياء والرياضيات
 * والأحياء مرة واحدة: أي رمز فيه عربي ولاتيني مع بعض مش سليم، لأن الرمز
 * العلمي بيتكتب بحروف لاتينية والأرقام، والكلمة العربية بتتكتب بحروف عربية.
 */
const ARABIC_LETTER = /[\u0621-\u064A]/;
const LATIN_LETTER = /[A-Za-z]/;

/** كلمة واحدة فيها الحروفين: «الأوmية»، «xالمقاومة». */
function mixedScriptTokens(text: string): string[] {
  const found: string[] = [];
  for (const token of text.split(/[\s،؛:()\[\]{}"'«»]+/)) {
    if (!token) continue;
    if (ARABIC_LETTER.test(token) && LATIN_LETTER.test(token)) found.push(token);
  }
  return found;
}

/**
 * قائمة رموز مفردة فيها عربي ولاتيني مع بعض: «ف,f»، «(d، ف)». الرمز الواحد
 * العربي لوحده مش مشكلة (زي «ف» للإزاحة في الفيزياء المصرية)، والمشكلة هي
 * الخلط جوه نفس القائمة.
 */
// لازم كل حرف في القائمة يكون رمزًا قائمًا بنفسه: قبله وبعده مش حرف.
// النسخة الأولى ما كانتش بتشترط الحد الأيمن، فـ«5I، فما» كانت بتتقري قائمة
// رموز «I، ف» — و«ف» دي أول حرف في «فما». النتيجة: 37 سؤالًا سليم من 132 في
// بنك أسئلة حقيقي اتوقفوا غلط، والبوابة بقت هي المشكلة بدل ما تكون الحل.
const SYMBOL_LIST =
  /(?<![\u0621-\u064AA-Za-z])[\u0621-\u064AA-Za-z](?:\s*[,،]\s*[\u0621-\u064AA-Za-z](?![\u0621-\u064AA-Za-z]))+/g;

function mixedSymbolLists(text: string): string[] {
  const out: string[] = [];
  for (const match of text.match(SYMBOL_LIST) ?? []) {
    const letters = match.replace(/[\s,،]/g, "");
    if (ARABIC_LETTER.test(letters) && LATIN_LETTER.test(letters)) out.push(match.trim());
  }
  return out;
}

/** بترجع المشاكل اللي في نص واحد (سؤال أو إجابة أو خطوة). */
export function findTextProblems(text: string): TextProblem[] {
  const problems: TextProblem[] = [];
  const seen = new Set<string>();

  const push = (found: string, note: string) => {
    const key = `${found}|${note}`;
    if (seen.has(key)) return;
    seen.add(key);
    problems.push({ found, note });
  };

  for (const pair of KNOWN_CONFUSIONS) {
    const match = text.match(pair.wrong);
    if (match) push(match[0], `الصح «${pair.right}»`);
  }

  if (PERSIAN_CHARS.test(text)) {
    const bad = text.match(new RegExp(`[^\\s]{0,6}[${PERSIAN_CHARS.source}][^\\s]{0,6}`));
    push(bad?.[0] ?? "حرف فارسي", "الحرف مش عربي: ي/ك/ه فارسية");
  }

  const triple = text.match(TRIPLE_LETTER);
  if (triple) push(triple[0], "حرف مكرر زيادة");

  // رمز علمي مخلوط: عربي ولاتيني في نفس الكلمة أو نفس قائمة الرموز.
  for (const token of mixedScriptTokens(text)) {
    push(token, "الرمز العلمي لازم يبقى بحروف لاتينية: فيه حرف عربي جوه الرمز");
  }
  for (const list of mixedSymbolLists(text)) {
    push(list, "قائمة رموز فيها حرف عربي وحرف لاتيني مع بعض");
  }

  return problems;
}

/**
 * وحدة مكتوبة ناقصة في الإجابة، أو في عبارة السؤال اللي الإجابة بتصدّقها.
 *
 * الحالة الحقيقية: سطح الكويز على ورقة فيزياء ٢٠١٧ ولّد سؤالين بنفس الغلط.
 * وحدة الفيض المغناطيسي في المنهج تسلا.متر² = ويبر، والاثنين كتبوا
 * «تسلا.متر» — واحد كمفتاح لسؤال اختيار، والتاني كعبارة (صح/خطأ) مفتاحها
 * «صحيحة». الطالب اللي يعرف الإجابة الصح بيتحسب غلط.
 *
 * مش بنفحص نص السؤال لوحده: «تسلا.متر» ممكن تكون اختيارًا غلط مقصود في سؤال
 * شغال، ووقفها هيوقف أسئلة سليمة. بنفحصها لما تكون الإجابة نفسها، أو لما
 * السؤال يقولها والإجابة بتأكدها.
 */
const WRONG_FLUX_UNIT = /تسلا\s*[.·]\s*متر(?!\s*(?:\^?\s*2|²))/;
const AFFIRMATIVE = /(?:^|\s)(?:صحيحة|صح|true|نعم|يب|بلى)(?:\s|$|\.|،)/i;
const NEGATIVE = /غير|خطأ|خطا|false|باطل/i;

export function findUnitProblems(question: { text: string; answer: string }): TextProblem[] {
  const answer = (question.answer ?? "").trim();
  const text = question.text ?? "";
  const problems: TextProblem[] = [];
  const note = "وحدة الفيض المغناطيسي تسلا.متر² = ويبر، مش تسلا.متر";

  if (WRONG_FLUX_UNIT.test(answer)) {
    problems.push({ found: (answer.match(WRONG_FLUX_UNIT) ?? [])[0] ?? "تسلا.متر", note });
    return problems;
  }
  if (WRONG_FLUX_UNIT.test(text) && AFFIRMATIVE.test(answer) && !NEGATIVE.test(answer)) {
    problems.push({
      found: (text.match(WRONG_FLUX_UNIT) ?? [])[0] ?? "تسلا.متر",
      note: `${note} — والإجابة بتأكد العبارة`,
    });
  }
  return problems;
}

/** المشاكل في سؤال كامل: النص + الإجابة + خطوات الحل. */
export function findQuestionTextProblems(question: {
  text: string;
  answer: string;
  solution_steps: string;
}): TextProblem[] {
  const all = [question.text, question.answer, question.solution_steps];
  const problems: TextProblem[] = [];
  const seen = new Set<string>();
  for (const part of all) {
    for (const problem of findTextProblems(part)) {
      const key = `${problem.found}|${problem.note}`;
      if (seen.has(key)) continue;
      seen.add(key);
      problems.push(problem);
    }
  }
  return problems;
}

/** جملة واحدة تتحط في ملاحظة السؤال. */
export function textProblemNote(problems: TextProblem[]): string {
  if (problems.length === 0) return "";
  const parts = problems.map((p) => `«${p.found}» (${p.note})`);
  return `كلام السؤال فيه مشكلة: ${parts.join("، ")}.`;
}
