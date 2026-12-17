/**
 * سطر الفحص الحسابي اللي بيتعرض تحت النموذج في مولد الامتحانات.
 *
 * الفحص بيدور على خطوات حل يحلها ويتحقق منها. امتحان مفيهوش خطوات حل
 * (زي ورقة أسئلة بس) مش بيتفحص، والسطر بيقول كده بصراحة بدل ما يعرض
 * «0 عدّى» اللي المدرس بيقراها «فشل» ويتعلم يتجاهل السطر كله.
 *
 * الأرقام لاتينية زي باقي البرنامج، ومفيش سطر بيعرض أصفار لوحده.
 */
export interface ExamCheckStatsLike {
  checked: number;
  passed: number;
  regenerated: number;
  filtered: number;
  unchecked: number;
}

const LATIN = "ar-EG-u-nu-latn";

function num(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat(LATIN, { maximumFractionDigits: 0 }).format(value);
}

export function formatExamCheckLine(stats: ExamCheckStatsLike): string {
  const verified = Math.max(0, stats.checked - stats.unchecked);
  if (verified === 0) {
    return "الفحص الحسابي مش بيتطبق على الامتحان ده: مفيهوش خطوات حل";
  }
  return `الفحص الحسابي: ${num(verified)} سؤال، ${num(stats.passed)} عدّى، ${num(
    stats.regenerated
  )} اتولدوا تاني، ${num(stats.filtered)} مستبعد`;
}
