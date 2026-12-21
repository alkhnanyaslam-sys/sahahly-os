/**
 * سياسة عدد الأسئلة: دالة نقية بلا أي استيراد، عشان تتاختبار بلا مفاتيح
 * وبلا شبكة. الملف مفصول عن quiz.ts لأن quiz.ts بيستورد الراوتر.
 */
export function questionCountFor(textLength: number, qualityScore: number | null): number {
  if (textLength < 1500) return 5;
  if (textLength < 6000) return 8;
  if (textLength < 15000) return 10;
  if (qualityScore !== null && qualityScore < 50) return 8;
  return 15;
}
