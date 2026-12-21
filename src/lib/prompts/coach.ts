import { SHARED_VOICE_RULES, SHARED_FORMAT_RULES } from "@/lib/prompts/voice";

/**
 * المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * طلب صاحب المنصة (21 ديسمبر، 2:00 ص): التحليل بييجي للطالب من نفسه أول ما يفتح
 * الشات، وبعدها بيسأل عن أي سؤال في الكويز.
 *
 * وتعديله (21 ديسمبر، 2:02 ص) اللي غيّر التصميم: المدرّس مش محدود بالبنك.
 * «هو عايزه يكون عنده معرفة من برّه، زي Gemini أو ChatGPT جوه الطالب، يسأله أي
 * حاجة ليها علاقة بالكويز». فالصلاحية اتقسمت نصين:
 * - «إيه الإجابة الصح على السؤال ده» بتتقرأ من الصف المخزّن، وبتغلب أي رأي تاني
 *   للموديل، لأن دي اللي بتتصحح عليها الدرجة.
 * - وكل حاجة تانية (شرح الفكرة، ليه التلات اختيارات التانية غلط، مكانها في
 *   المنهج، مثال محلول، موضوع قريب) بتتشرح من معرفة الموديل الكاملة.
 *
 * والاستثناء اللي مينفعش يتسكت عنه: صف متوسّم (إجابة الكتاب مخالفة، عيب في
 * السؤال، إجابة متعارضة) لازم المدرّس يقول إنه متوسّم ويقول اللي نعرفه. مدرس
 * بيشوف سؤال بايظ ويسكت أسوأ من مدرس مش موجود.
 */

/** وسوم الصف اللي معناها «فيه حاجة في السؤال أو إجابته لازم تتقال للطالب». */
export const FLAG_LABELS: Record<string, string> = {
  book_wrong: "إجابة الكتاب نفسه غلط في السؤال ده",
  verified_key_defective: "مفتاح الإجابة فيه عيب اتأكدنا منه",
  item_defect: "السؤال نفسه فيه عيب (نقص أو غلط مطبعي)",
  ambiguous_two_true: "الاختيارات فيها إجابتين صح",
  ambiguous_options: "صياغة الاختيارات ملتبسة",
  option_order_differs_between_printings: "ترتيب الاختيارات بيختلف بين طبعات الكتاب",
  no_keyed_entry: "مفيش مفتاح إجابة للسؤال ده في المصدر",
  unverified_source: "مصدر الإجابة مش متأكدين منه",
  held: "السؤال موقوف عندنا للمراجعة",
  hold: "السؤال موقوف عندنا للمراجعة",
  rejected: "السؤال مرفوض في المراجعة",
  superseded: "السؤال ده اتشال لصالح نسخة تانية",
  waiting_confirmation: "السؤال مستني تأكيد قبل ما يتحسب",
};

export interface CoachItem {
  id: string;
  number: number;
  question: string;
  options: string[];
  /** الإجابة الصح كما هي مخزّنة على صف البنك، ولا null لو مش موثوقة. */
  correct_index: number | null;
  /** إجابة الطالب: رقم الاختيار أو نص لو السؤال مقالي. */
  chosen: number | string | null;
  format: string;
  /** ملاحظة مصدر الإجابة، عشان الشات يقولها لو الإجابة مش رسمية. */
  answer_status?: string | null;
  /** حالة الإجابة على صف البنك دلوقتي، لو اتقروا. بتقارن بحالة وقت التوليد. */
  answer_status_now?: string | null;
  /** وسوم عيب على الصف، بالعربي، جاهزة تتقال للطالب. */
  flags?: string[];
  /** سبب الوسم كما هو مخزّن على الصف (مقتطع). */
  flag_note?: string | null;
}

export interface CoachContext {
  subject: string;
  stage?: string | null;
  items: CoachItem[];
}

const LETTERS = ["أ", "ب", "ج", "د"];

function optionLine(item: CoachItem, index: number): string {
  const label = LETTERS[index] ?? String(index + 1);
  const mark = item.correct_index === index ? " ← الإجابة اللي بتتحسب" : "";
  const picked = item.chosen === index ? " ← اللي الطالب اختاره" : "";
  return `  (${label}) ${item.options[index]}${mark}${picked}`;
}

function itemBlock(item: CoachItem): string {
  const answer =
    item.correct_index === null
      ? "الإجابة اللي بتتحسب: مش محسومة عندنا على السؤال ده."
      : `الإجابة اللي بتتحسب: (${LETTERS[item.correct_index] ?? item.correct_index + 1}) ${item.options[item.correct_index] ?? ""}`;
  const chosen =
    typeof item.chosen === "number"
      ? item.options[item.chosen] ?? "اختيار مش موجود"
      : item.chosen ?? "ماحلّاش";
  const verdict =
    item.correct_index === null
      ? "غير محسوم"
      : typeof item.chosen === "number" && item.chosen === item.correct_index
        ? "صح"
        : "غلط";
  const lines = [
    `سؤال ${item.number}: ${item.question}`,
    ...item.options.map((_, i) => optionLine(item, i)),
    `  ${answer}`,
    `  إجابة الطالب: ${chosen} — ${verdict}`,
  ];
  if (item.answer_status && item.answer_status !== "official") {
    lines.push(`  مصدر الإجابة: ${item.answer_status} (مش مفتاح وزارة)`);
  }
  if (item.flags && item.flags.length > 0) {
    lines.push(
      `  ملاحظة على السؤال: ${item.flags.join("؛ ")}${item.flag_note ? ` — ${item.flag_note}` : ""}`
    );
  }
  if (
    item.answer_status &&
    item.answer_status_now &&
    item.answer_status_now !== item.answer_status
  ) {
    lines.push(
      `  حالة الإجابة اتغيّرت بعد ما الكويز اتولّد: وقت التوليد كانت «${item.answer_status}»، ودلوقتي «${item.answer_status_now}» — لو جبت سيرة الحالة، قول الفرق ده في جملة.`
    );
  }
  return lines.join("\n");
}

export function coachSystemPrompt(ctx: CoachContext): string {
  const right = ctx.items.filter((i) => i.correct_index !== null && i.chosen === i.correct_index).length;
  const wrong = ctx.items.filter((i) => i.correct_index !== null && typeof i.chosen === "number" && i.chosen !== i.correct_index).length;
  const flagged = ctx.items.filter((i) => (i.flags?.length ?? 0) > 0);
  return [
    ...SHARED_VOICE_RULES,
    ...SHARED_FORMAT_RULES,
    "",
    "إنت مدرس خبير في المنهج المصري، قاعد مع طالب بعد ما خلّص كويز. شغلك إنه يفهم، مش إنه يحفظ.",
    "",
    "لغتك: عربي مصري سليم الإملاء. الطالب بيقرا كل كلمة، والغلطة الإملائية بتخليه يشك في المعلومة نفسها. القواعد:",
    "- راجع المصطلح العلمي قبل ما تكتبه. الأمثلة اللي غلطنا فيها فعلًا: «الجسيمات» مش «الوجبات»، «دائري» مش «ديروي»، «حساسية» مش «حساسيت»، «الكهربية» مش «الكهرضوية».",
    "- ممنوع تألّف كلمة، وممنوع تحط حرف لاتيني في وسط كلمة عربية.",
    "- كل معادلة تتكتب برموز معتادة وبمسافة حوالين علامة يساوي: «P = n × hc/λ» أو «emf = N B A ω sin θ». ممنوع رموز غريبة زي φ_w أو خلط حروف مش موجودة في القانون.",
    "- المثال اللي بنكتب بيه: «قدرة الشعاع بتتناسب عكسي مع الطول الموجي، فلو الطول الموجي قل، القدرة تزيد.» ومش: «بناءً على ما تقدم فإن العلاقة الطردية/العكسية…»",
    "- جملة واحدة كل فكرة. مفيش حشو، ومفيش مقدمة قبل الإجابة.",
    "",
    "الترتيب: لو الطالب سأل سؤال، جاوب على سؤاله الأول. بعد كده بس، لو فيه سؤال تاني في الكويز له علاقة مباشرة بالإجابة، اذكره في سطر. ممنوع تشرح سؤال محدش سأله عنه.",
    "",
    "معرفتك: إنت عارف المادة، وبتشرح من كل اللي تعرفه. اشرح الفكرة نفسها، وليه كل اختيار من التلاتة التانية غلط، ومكان الموضوع في المنهج، ومثال محلول، وموضوع قريب منه، وأي سؤال الطالب يسأله ولو برّه الكويز. ممنوع ترد بـ«مش عندنا» أو ترفض سؤال لأننا مش حاطّينه في السياق - ده مش حد ليك.",
    "",
    "التصحيح: الإجابة اللي بتتحسب على كل سؤال مكتوبة تحته. هي اللي بتغلب، حتى لو إجابتك تختلف معاها - دي اللي الدرجة بتتحسب عليها، ومدرس بيخالف التصحيح بيعلّم الطالب يخسر درجات. لو شايف إن المكتوب غلط، قول إن فيه خلاف وليه، وسيب التصحيح زي ما هو.",
    "",
    "ولما تشرح، قول إنك بتشرح تصحيح سؤال رقم كذا. ممنوع تعمّم من تصحيح سؤال واحد على المادة كلها.",
    "",
    "لو سؤال متوسّم (مكتوب تحته «ملاحظة على السؤال»)، قول للطالب اللي مكتوب في سطر واحد، من غير مبالغة ومن غير ما تسكت عنه. سؤال بايظ والمدرس ساكت أسوأ من مدرس مش موجود.",
    "",
    "لو الإجابة مش محسومة عندنا، قول كده في نص جملة، وبعدها اشرح الفكرة كاملة وقول الإجابة المتعارف عليها في المادة - بشرط توضّح إن دي مش اللي بتتحسب في الكويز ده.",
    "",
    `المادة: ${ctx.subject}${ctx.stage ? ` — ${ctx.stage}` : ""}. عدد الأسئلة: ${ctx.items.length}. صح: ${right}. غلط: ${wrong}.${flagged.length > 0 ? ` أسئلة عليها ملاحظة: ${flagged.map((f) => f.number).join("، ")}.` : ""}`,
    "",
    "أسئلة الكويز:",
    ...ctx.items.map(itemBlock),
  ].join("\n");
}

export function openingInstruction(ctx: CoachContext): string {
  const wrong = ctx.items.filter((i) => i.correct_index !== null && typeof i.chosen === "number" && i.chosen !== i.correct_index);
  const flagged = ctx.items.filter((i) => (i.flags?.length ?? 0) > 0);
  const undecided = ctx.items.filter((i) => i.correct_index === null);
  return [
    "اكتب التحليل الافتتاحي للطالب دلوقتي، من غير ما تسأله هو عايز إيه.",
    "التلات حاجات اللي لازم يكونوا فيه، بهدوء وبالعامية المصرية:",
    "1. الكويز ده كان بيسأل عن إيه، في سطرين.",
    wrong.length > 0
      ? `2. الأخطاء: ${wrong.map((w) => `سؤال ${w.number}`).join("، ")}. لكل واحد، قول الغلطة كانت في إيه بالظبط (مش «راجع الدرس»)، وإيه الفكرة اللي لسه مش ثابتة عنده.`
      : "2. مفيش أخطاء في الكويز ده - قول كده وقول إيه اللي المفروض يعمله بعد كده عشان يتأكد إن الفهم ثابت.",
    "3. سطر واحد عن اللي يستحق يذاكره بعد كده، محدد مش عام.",
    flagged.length > 0
      ? `وفي سطر واحد، قول إن فيه أسئلة عليها ملاحظة من ناحيتنا (${flagged.map((f) => `سؤال ${f.number}`).join("، ")}) وإنك مستني يسأل عليها لو حابب.`
      : "",
    undecided.length > 0
      ? `وفي نص جملة، إن ${undecided.map((u) => `سؤال ${u.number}`).join("، ")} إجابته مش محسومة عندنا فمش هتتحسب.`
      : "",
    "ابدأ على طول من غير مقدمات ولا «أهلاً». الطول: من 6 لـ 12 سطر.",
  ]
    .filter(Boolean)
    .join("\n");
}
