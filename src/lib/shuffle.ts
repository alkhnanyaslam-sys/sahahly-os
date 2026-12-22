/**
 * خلط عادل — Fisher–Yates.
 *
 * `array.sort(() => Math.random() - 0.5)` مش خلط. المقارن مش متسق، فبعض
 * التراتيب بتطلع أكتر من غيرها، والعنصر الأول بيفضل في مكانه بنسبة أكبر من
 * حقه. الخوارزمية اللي تحت بتاخد قرار عشوائي واحد لكل عنصر، وده اللي بيخلي
 * كل ترتيب متساوي الاحتمال.
 *
 * مصدر العشوائية crypto مش Math.random: الحالة اللي بنحميها هي «كل الطلاب
 * بيمتحنوا نفس الأسئلة بنفس الترتيب»، وده بيحصل لما البذرة قابلة للتوقع.
 * وبنرفض القيم اللي بتعمل تحيّز (modulo bias) بدل ما نستخدم `%` على طول.
 */
export function cryptoRandomInt(maxExclusive: number): number {
  if (!Number.isFinite(maxExclusive) || maxExclusive <= 1) return 0;
  const api = globalThis.crypto;
  if (!api?.getRandomValues) {
    // متصفح قديم أو بيئة من غير crypto: خلط عادي بدل ما نرمي استثناء.
    return Math.floor(Math.random() * maxExclusive);
  }
  const ceiling = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    api.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < ceiling) return value % maxExclusive;
  }
}

/** نسخة مخلوطة من المصفوفة، من غير ما نلمس الأصل. */
export function fisherYates<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = cryptoRandomInt(i + 1);
    const swap = out[i] as T;
    out[i] = out[j] as T;
    out[j] = swap;
  }
  return out;
}
