/**
 * اسم درس يبان للمدرس بدل مفتاح البنك.
 *
 * المفتاح اللي في البنك هو سلسلة الشاحن نفسه: «physics-emtehan:ch1:l1» أو
 * «2026-physics:m7». طبعه على الشاشة بيوري اسم الكتاب وهاش، والمدرس مش
 * المفروض يشوف ده (قرار صاحب المنصة). الاسم هنا بيتقرا من تركيب المفتاح
 * نفسه - الفصل والدرس والوحدة - ومش بيتألّف: اللي مش معروف بيطلع «درس»
 * مع العدد، واللي مكتوب عربي أصلاً (زي «الدعامة في الكائنات الحية») بيتطبع
 * زي ما هو لأنه عنوان مش مفتاح.
 */
export function lessonLabel(key: string | null | undefined): string | null {
  const raw = (key ?? "").trim();
  if (!raw) return null;
  const parts = raw.split(/[:/|]+/).map((part) => part.trim()).filter(Boolean);
  const words: string[] = [];
  for (const part of parts) {
    if (/[\u0600-\u06FF]/.test(part)) {
      words.push(part);
      continue;
    }
    let m = /^ch(?:apter)?\.?\s*0*(\d+)$/i.exec(part);
    if (m) { words.push(`الفصل ${m[1]}`); continue; }
    m = /^(?:l|lesson)\.?\s*0*(\d+)$/i.exec(part);
    if (m) { words.push(`الدرس ${m[1]}`); continue; }
    m = /^(?:u|unit)\.?\s*0*(\d+)$/i.exec(part);
    if (m) { words.push(`الوحدة ${m[1]}`); continue; }
    // أي حاجة تانية (اسم كتاب، هاش، m7، q12) مش بتتطبع.
  }
  if (words.length > 0) return words.join(" — ");
  // مفيش جزء مفهوم: بنعرض آخر جزء من المفتاح زي ما هو. «درس» بلا رقم بتقول
  // للمدرس إن فيه درس وهي مش عارفة هو إيه؛ المفتاح الخام أصدق — CT1 مفهومة،
  // و«درس» مش مفهومة. (قرار صاحب المنصة ٢١ ديسمبر.)
  return parts[parts.length - 1] ?? raw;
}
