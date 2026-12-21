/** يوم القاهرة: السقوف اليومية بتتحسب بتوقيت الطالب، مش UTC. */
export function cairoDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function isSameCairoDay(iso: string, reference: Date = new Date()): boolean {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return false;
  return cairoDateKey(value) === cairoDateKey(reference);
}
