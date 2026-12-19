/**
 * استحقاق الحساب: مين مفعّل لحد امتى.
 *
 * المنصة هي اللي بتحصّل من المدرس ومن الطالب، والتحديد بيتعمل يدوي من لوحة
 * المالك بعد الاتفاق على واتساب. الجدول واحد للنوعين، والصف بيكتب تاريخ
 * انتهاء، والقفل نفسه لسه زي ما هو (مش بيتغير من هنا).
 */
export type EntitlementKind = "teacher" | "student";
export type EntitlementAction =
  | "month"
  | "quarter"
  | "extend"
  | "stop"
  | "full_access"
  | "full_access_off";

export interface EntitlementRow {
  id: string;
  kind: EntitlementKind;
  subject_id: string;
  status: "active" | "stopped";
  ends_at: string | null;
  note: string | null;
  updated_at: string;
  /** وصول كامل لكل الباقات، ممنوح من المالك. */
  full_access?: boolean | null;
  /** مين منح الوصول الكامل. */
  granted_by?: string | null;
}

export const ENTITLEMENT_DAYS: Record<Exclude<EntitlementAction, "stop" | "full_access" | "full_access_off">, number> = {
  month: 30,
  quarter: 90,
  extend: 30,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** تاريخ الانتهاء الجديد: بيمدّد من آخر تاريخ ساري، أو من النهاردة لو مفيش. */
export function nextEndsAt(
  current: string | Date | null | undefined,
  action: Exclude<EntitlementAction, "stop" | "full_access" | "full_access_off">,
  now: Date = new Date()
): Date {
  const currentEnd = current ? new Date(current) : null;
  const base =
    currentEnd && !Number.isNaN(currentEnd.getTime()) && currentEnd.getTime() > now.getTime()
      ? currentEnd
      : now;
  return new Date(base.getTime() + ENTITLEMENT_DAYS[action] * DAY_MS);
}

/** حالة الحساب كما تظهر في اللوحة. */
export function entitlementState(
  row: Pick<EntitlementRow, "status" | "ends_at"> | null,
  now: Date = new Date()
): { key: "none" | "active" | "expired" | "stopped"; label: string } {
  if (!row) return { key: "none", label: "من غير تفعيل" };
  if (row.status === "stopped") return { key: "stopped", label: "موقوف" };
  if (!row.ends_at) return { key: "active", label: "مفعّل" };
  const ends = new Date(row.ends_at);
  if (Number.isNaN(ends.getTime())) return { key: "active", label: "مفعّل" };
  return ends.getTime() > now.getTime()
    ? { key: "active", label: "مفعّل" }
    : { key: "expired", label: "منتهي" };
}
