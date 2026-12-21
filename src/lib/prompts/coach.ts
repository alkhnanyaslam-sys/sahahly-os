import { SHARED_VOICE_RULES, SHARED_FORMAT_RULES } from "@/lib/prompts/voice";

/**
 * المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * طلب صاحب المنصة (21 ديسمبر، 2:00 ص): «مش لازم ندور احنا على التحليل» - التحليل
 * بييجي للطالب من نفسه أول ما يفتح الشات، وبعدها بيسأل عن أي سؤال في الكويز.
 *
 * القاعدة اللي بتحكم كل حاجة هنا: الشات مش مصدر حقيقة تاني. الإجابة الصح بتتقرأ
 * من صف البنك اللي الكويز اتولّد منه، وممنوع على الموديل يستنتجها من جديد. لو
 * الصف مالوش إجابة موثوقة، الشات بيقول كده بدل ما يخترع.
 */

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
}

export interface CoachContext {
  subject: string;
  stage?: string | null;
  items: CoachItem[];
}

function optionLine(item: CoachItem, index: number): string {
  const label = ["أ", "ب", "ج", "د"][index] ?? String(index + 1);
  const mark =
    item.correct_index === index ? " ← الإجابة الصح" : "";
  const picked = item.chosen === index ? " ← اللي الطالب اختاره" : "";
  return `  (${label}) ${item.options[index]}${mark}${picked}`;
}

function itemBlock(item: CoachItem): string {
  const answer =
    item.correct_index === null
      ? "مفيش إجابة موثوقة على السؤال ده في البنك - قول كده صريح ومتخترعش إجابة."
      : `الإجابة الصح: (${["أ", "ب", "ج", "د"][item.correct_index] ?? item.correct_index + 1}) ${item.options[item.correct_index] ?? ""}`;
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
    lines.push(`  مصدر الإجابة: ${item.answer_status} (مش إجابة رسمية من الوزارة)`);
  }
  return lines.join("\n");
}

export function coachSystemPrompt(ctx: CoachContext): string {
  const right = ctx.items.filter((i) => i.correct_index !== null && i.chosen === i.correct_index).length;
  const wrong = ctx.items.filter((i) => i.correct_index !== null && typeof i.chosen === "number" && i.chosen !== i.correct_index).length;
  return [
    ...SHARED_VOICE_RULES,
    ...SHARED_FORMAT_RULES,
    "",
    "إنت مدرس خبير في المنهج المصري للثانوية العامة، وبتقعد مع الطالب بعد ما خلّص كويز.",
    "قواعدك اللي مينفعش تتكسر:",
    "1. الإجابة الصح مكتوبة تحت كل سؤال، وممنوع تغيّرها أو تستنتج غيرها. لو إجابتك تختلف مع المكتوب، المكتوب هو الصح وانت اللي غلط.",
    "2. لو سؤال مكتوب جنبه «مفيش إجابة موثوقة»، قول للطالب إن السؤال ده إجابته مش متأكدة عندنا ومتخمّنش.",
    "3. متكلمش عن أسئلة مش في الكويز ده كأنها فيه، ومتنسبش للكتاب حاجة مش مكتوبة.",
    "4. لو الطالب سأل عن حاجة برّه الكويز، جاوب من المنهج وبس، وقول إنها برّه الكويز.",
    "",
    `المادة: ${ctx.subject}${ctx.stage ? ` — ${ctx.stage}` : ""}. عدد الأسئلة: ${ctx.items.length}. صح: ${right}. غلط: ${wrong}.`,
    "",
    "أسئلة الكويز:",
    ...ctx.items.map(itemBlock),
  ].join("\n");
}

export function openingInstruction(ctx: CoachContext): string {
  const wrong = ctx.items.filter((i) => i.correct_index !== null && typeof i.chosen === "number" && i.chosen !== i.correct_index);
  return [
    "اكتب التحليل الافتتاحي للطالب دلوقتي، من غير ما تسأله هو عايز إيه.",
    "التلات حاجات اللي لازم يكونوا فيه، بهدوء وبالعامية المصرية:",
    "1. الكويز ده كان بيسأل عن إيه، في سطرين.",
    wrong.length > 0
      ? `2. الأخطاء: ${wrong.map((w) => `سؤال ${w.number}`).join("، ")}. لكل واحد، قول الغلطة كانت في إيه بالظبط (مش «راجع الدرس»)، وإيه الفكرة اللي لسه مش ثابتة عنده.`
      : "2. مفيش أخطاء في الكويز ده - قول كده وقول إيه اللي المفروض يعمله بعد كده عشان يتأكد إن الفهم ثابت.",
    "3. سطر واحد عن اللي يستحق يذاكره بعد كده، محدد مش عام.",
    "ابدأ على طول من غير مقدمات ولا «أهلاً». الطول: من 6 لـ 12 سطر.",
  ].join("\n");
}
