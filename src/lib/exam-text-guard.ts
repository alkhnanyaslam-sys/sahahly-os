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
const KNOWN_CONFUSIONS: Array<{ wrong: RegExp; right: string }> = [
  { wrong: /الأوروبية/g, right: "الأومية" },
  { wrong: /الاوروبية/g, right: "الأومية" },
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
