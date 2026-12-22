/**
 * خلط Fisher-Yates — ترتيب عشوائي صحيح لكل محاولة جديدة.
 *
 * `sort(() => Math.random() - 0.5)` خلط متحيّز: ترتيبات معينة بتطلع أكتر
 * من غيرها حسب محرك الفرز، فطلبة كتير بياخدوا ترتيبات شبه بعض. هنا كل
 * عنصر بيتبدّل مع موضع عشوائي من اللي لسه ما اتخلطش، فكل الترتيبات
 * متساوية الاحتمال.
 */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/**
 * اختيارات ترتيبها جزء من معناها: خلطها بيكسر السؤال.
 * «كل ما سبق» لازم تفضل آخر اختيار، والاختيارات الرقمية المتسلسلة
 * (١، ٢، ٣، ٤) ترتيبها منطقي، وأي اختيار بيشاور على اختيار تاني
 * («أ وب معًا») مكانه مربوط بمواضع غيره.
 */
const ORDER_BOUND = /كل ما سبق|جميع ما سبق|كل ما يلي|ما سبق|أ\s*و\s*ب|الأول والثاني|all of the above|none of the above/i;

export function optionsAreOrderBound(options: readonly string[]): boolean {
  if (options.some((option) => ORDER_BOUND.test(option))) return true;
  const numbers = options.map((option) => {
    const match = option.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).match(/-?\d+(?:\.\d+)?/);
    const stripped = option.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[\s،,.%٪:؛()\-–—]/g, "");
    return match && stripped === match[0].replace(".", "") ? Number(match[0]) : null;
  });
  if (numbers.every((n) => n !== null)) {
    const sorted = [...(numbers as number[])].sort((a, b) => a - b);
    if (numbers.every((n, i) => n === sorted[i] || n === sorted[sorted.length - 1 - i])) return true;
  }
  return false;
}

export interface ShuffledOptions {
  options: string[];
  optionsLatex: string[] | null;
  correctIndex: number | null;
  acceptedIndices: number[] | null;
}

/**
 * خلط اختيارات سؤال واحد مع بقاء الإجابة الصحيحة مربوطة باختيارها.
 * الأسئلة ذات الترتيب المنطقي بتعدي زي ما هي.
 */
export function shuffleOptions(input: {
  options: readonly string[];
  optionsLatex?: readonly string[] | null;
  correctIndex: number | null;
  acceptedIndices?: readonly number[] | null;
}, random: () => number = Math.random): ShuffledOptions {
  const latex = input.optionsLatex && input.optionsLatex.length === input.options.length
    ? [...input.optionsLatex]
    : null;
  if (input.options.length < 2 || optionsAreOrderBound(input.options)) {
    return {
      options: [...input.options],
      optionsLatex: latex,
      correctIndex: input.correctIndex,
      acceptedIndices: input.acceptedIndices ? [...input.acceptedIndices] : null,
    };
  }
  const order = shuffle(input.options.map((_, i) => i), random);
  const remap = (index: number | null) => (index === null ? null : order.indexOf(index));
  return {
    options: order.map((i) => input.options[i]!),
    optionsLatex: latex ? order.map((i) => latex[i]!) : null,
    correctIndex: remap(input.correctIndex),
    acceptedIndices: input.acceptedIndices
      ? input.acceptedIndices.map((i) => order.indexOf(i)).filter((i) => i >= 0)
      : null,
  };
}
