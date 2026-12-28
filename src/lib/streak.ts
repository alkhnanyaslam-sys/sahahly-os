/**
 * سلسلة أيام المذاكرة المتتالية من نشاط حقيقي (تواريخ كويزات منتهية)،
 * محسوبة بتوقيت القاهرة. لو النهاردة لسه مفيش نشاط بس امبارح كان فيه،
 * السلسلة بتفضل معروضة (اليوم لسه ما خلصش) بدل ما تصفّر فجأة.
 * صفر = مفيش سلسلة حالية، والواجهة بتعرض حالة بداية مشجعة.
 */
const DAY_MS = 86_400_000;

function cairoDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function studyStreak(activityDates: readonly string[], now = new Date()): number {
  const days = new Set<string>();
  for (const value of activityDates) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) days.add(cairoDayKey(date));
  }
  if (days.size === 0) return 0;

  let cursor = now;
  if (!days.has(cairoDayKey(cursor))) {
    cursor = new Date(now.getTime() - DAY_MS);
    if (!days.has(cairoDayKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(cairoDayKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - DAY_MS);
  }
  return streak;
}
