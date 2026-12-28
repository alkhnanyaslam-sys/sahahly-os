import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout, resolveRange, type RangeKey } from "@/lib/owner-center";
import { formatMonthLabel, formatShortDate } from "@/lib/utils";

/**
 * مساعدات بيانات مركز تحكم المالك (الرئيسية + التحليلات).
 * قواعد ثابتة: عدّادات head:true، كاشات الملخص بدل مسح question_bank،
 * مهلة إلغاء لكل استعلام، وصفحات 1000 صف عند جلب طوابع زمنية للرسوم
 * بسقف واضح يُعلن في الواجهة لو اتلمس.
 */

export type Admin = ReturnType<typeof createAdminClient>;

// جداول مش موجودة في أنواع Database المولّدة (كاشات، استحقاقات، كتب…).
// eslint-disable-next-line
export function table(admin: Admin, name: string): any {
  // eslint-disable-next-line
  return (admin as any).from(name);
}

export type CountResult = { count: number | null; error: boolean };

/** عدّاد head:true — مفيش صفوف بترجع، بس الرقم. */
export async function countRows(
  // eslint-disable-next-line
  query: any
): Promise<CountResult> {
  try {
    const { count, error } = await query.abortSignal(ownerTimeout());
    if (error || typeof count !== "number") return { count: null, error: true };
    return { count, error: false };
  } catch {
    return { count: null, error: true };
  }
}


/** أجزاء التاريخ بتوقيت القاهرة — كل حدود الفترات والحبيبات عليها. */
export type CairoParts = { year: number; month: number; day: number; hour: number };

const cairoFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hour12: false,
});

export function cairoParts(date: Date): CairoParts {
  const parts = Object.fromEntries(
    cairoFormatter.formatToParts(date).map((part) => [part.type, part.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
  };
}

/** لحظة UTC المقابلة لبداية يوم تقويمي في القاهرة. */
function cairoDayStart(year: number, month: number, day: number): Date {
  let guess = Date.UTC(year, month - 1, day);
  for (let i = 0; i < 2; i += 1) {
    const parts = cairoParts(new Date(guess));
    const partsAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour);
    guess -= partsAsUtc - Date.UTC(year, month - 1, day);
  }
  return new Date(guess);
}

export function cairoMonthKey(date: Date): string {
  const parts = cairoParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
}

export type RangeInfo = {
  key: RangeKey;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  label: string;
};

const RANGE_LABELS: Record<RangeKey, string> = {
  today: "اليوم",
  "7d": "آخر 7 أيام",
  "30d": "آخر 30 يومًا",
  "90d": "آخر 90 يومًا",
  year: "من بداية السنة",
  custom: "فترة مخصصة",
};

/**
 * resolveRange من الأساس المشترك + حراسة: تواريخ مخصصة غير صالحة ترجع
 * لآخر 30 يومًا، و«إلى» بتاريخ فقط تشمل اليوم كله، والمقارنة السابقة
 * لليوم هي نفس الجزء المنقضي من إمبارح.
 */
export function ownerRange(searchParams: Record<string, string | string[] | undefined>): RangeInfo {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") params.set(key, value);
  }
  let { key, from, to } = resolveRange(params);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
    const fallback = resolveRange(new URLSearchParams({ range: "30d" }));
    key = "30d";
    from = fallback.from;
    to = fallback.to;
  }
  // حدود اليوم/السنة/المخصص بتوقيت القاهرة مش توقيت السيرفر.
  const nowParts = cairoParts(new Date());
  if (key === "today") {
    from = cairoDayStart(nowParts.year, nowParts.month, nowParts.day);
    to = new Date();
  } else if (key === "year") {
    from = cairoDayStart(nowParts.year, 1, 1);
    to = new Date();
  } else if (key === "custom") {
    const fromParam = params.get("from");
    const toParam = params.get("to");
    if (fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam)) {
      const [y, m, d] = fromParam.split("-").map(Number);
      from = cairoDayStart(y, m, d);
    }
    if (toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
      const [y, m, d] = toParam.split("-").map(Number);
      // «إلى» شاملة اليوم كله بتوقيت القاهرة.
      to = cairoDayStart(y, m, d + 1);
    }
    if (from >= to) {
      const fallback = resolveRange(new URLSearchParams({ range: "30d" }));
      key = "30d";
      from = fallback.from;
      to = fallback.to;
    }
  }
  const span = to.getTime() - from.getTime();
  const prevTo = key === "today" ? new Date(to.getTime() - 86400000) : new Date(from.getTime());
  const prevFrom = key === "today" ? new Date(from.getTime() - 86400000) : new Date(from.getTime() - span);
  return { key, from, to, prevFrom, prevTo, label: RANGE_LABELS[key] };
}

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "today", label: "اليوم" },
  { key: "7d", label: "7 أيام" },
  { key: "30d", label: "30 يومًا" },
  { key: "90d", label: "90 يومًا" },
  { key: "year", label: "السنة" },
];

/* ------------------------------------------------------------------ */
/* جلب صفوف خفيفة بصفحات (سقف PostgREST ألف صف في الرد)               */
/* ------------------------------------------------------------------ */

export const ROW_CAP = 10000;

export type PagedResult<T> = { rows: T[]; truncated: boolean; error: boolean };

/**
 * يجلب أعمدة خفيفة بصفحات متسلسلة 1000 صف لحد ROW_CAP.
 * build(from, to) لازم يرجع استعلام مرتب بـrange جاهز.
 */
export async function fetchPaged<T>(
  // eslint-disable-next-line
  build: (from: number, to: number) => any,
  cap = ROW_CAP
): Promise<PagedResult<T>> {
  const rows: T[] = [];
  try {
    for (let start = 0; start < cap; start += 1000) {
      const { data, error } = await build(start, Math.min(start + 999, cap - 1)).abortSignal(
        ownerTimeout(8000)
      );
      if (error) return { rows, truncated: false, error: true };
      const page = (data ?? []) as T[];
      rows.push(...page);
      if (page.length < 1000) return { rows, truncated: false, error: false };
    }
    return { rows, truncated: true, error: false };
  } catch {
    return { rows, truncated: false, error: true };
  }
}

/** طوابع زمنية لعمود تاريخ داخل فترة، مع فلتر إضافي اختياري. */
export async function fetchTimestamps(
  admin: Admin,
  tableName: string,
  column: string,
  from: Date,
  to: Date,
  // eslint-disable-next-line
  refine?: (query: any) => any
): Promise<PagedResult<string>> {
  const result = await fetchPaged<Record<string, string | null>>((start, end) => {
    let query = table(admin, tableName)
      .select(column)
      .gte(column, from.toISOString())
      .lt(column, to.toISOString())
      .order(column, { ascending: true })
      .range(start, end);
    if (refine) query = refine(query);
    return query;
  });
  return {
    rows: result.rows.map((row) => row[column]).filter((value): value is string => Boolean(value)),
    truncated: result.truncated,
    error: result.error,
  };
}

/* ------------------------------------------------------------------ */
/* تجميع السلاسل الزمنية                                               */
/* ------------------------------------------------------------------ */

export type Grain = "hour" | "day" | "week" | "month";

export function autoGrain(from: Date, to: Date): Grain {
  const days = (to.getTime() - from.getTime()) / 86400000;
  if (days <= 2) return "hour";
  if (days <= 92) return "day";
  if (days <= 400) return "week";
  return "month";
}

/**
 * التجميع بتقويم القاهرة (مش توقيت السيرفر): بنستخرج أجزاء التاريخ
 * بتوقيت Africa/Cairo وبنشتغل عليها كتقويم صرف.
 */
/** مفتاح الحبيبة كنص تقويمي قابل للفرز والمقارنة. */
function bucketKey(parts: CairoParts, grain: Grain): string {
  const ymd = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  if (grain === "hour") return `${ymd}T${String(parts.hour).padStart(2, "0")}`;
  if (grain === "month") return ymd.slice(0, 7);
  if (grain === "week") {
    // بداية الأسبوع السبت (أسبوع العمل المصري).
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
    const shift = (date.getUTCDay() + 1) % 7;
    date.setUTCDate(date.getUTCDate() - shift);
    return date.toISOString().slice(0, 10);
  }
  return ymd;
}

function bucketLabel(key: string, grain: Grain): string {
  if (grain === "hour") {
    const hour = Number(key.slice(11, 13));
    return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { hour: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(2000, 0, 1, hour))
    );
  }
  if (grain === "month") return formatMonthLabel(key);
  const [year, month, day] = key.split("-").map(Number);
  // ظهر UTC عشان formatShortDate (القاهرة) ما يزحزحش اليوم.
  return formatShortDate(new Date(Date.UTC(year, month - 1, day, 12)));
}

/** مفاتيح الحبيبات المتتالية من بداية الفترة لنهايتها. */
function bucketKeys(from: Date, to: Date, grain: Grain): string[] {
  const keys: string[] = [];
  const start = cairoParts(from);
  // مؤشر تقويمي صرف (UTC كحامل أرقام بس).
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day, start.hour));
  if (grain === "month") cursor.setUTCDate(1);
  if (grain === "week") {
    const shift = (cursor.getUTCDay() + 1) % 7;
    cursor.setUTCDate(cursor.getUTCDate() - shift);
  }
  const endKey = bucketKey(cairoParts(new Date(to.getTime() - 1)), grain);
  // سقف أمان: 400 نقطة كحد أقصى لأي رسم.
  for (let i = 0; i < 400; i += 1) {
    const key = bucketKey(
      {
        year: cursor.getUTCFullYear(),
        month: cursor.getUTCMonth() + 1,
        day: cursor.getUTCDate(),
        hour: cursor.getUTCHours(),
      },
      grain
    );
    keys.push(key);
    if (key >= endKey) break;
    if (grain === "hour") cursor.setUTCHours(cursor.getUTCHours() + 1);
    else if (grain === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (grain === "week") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys;
}

export type SeriesPoint = { label: string } & Record<string, string | number>;

/**
 * يدمج سلاسل طوابع زمنية في نقاط رسم واحدة بنفس الحبيبات،
 * مع تعبئة الفترات الفاضية بصفر عشان المحور يفضل متصل.
 */
export function bucketize(
  series: Record<string, string[]>,
  from: Date,
  to: Date,
  grain: Grain
): SeriesPoint[] {
  const keys = Object.keys(series);
  const counts = new Map<string, Record<string, number>>();
  for (const key of keys) {
    for (const stamp of series[key]) {
      const date = new Date(stamp);
      if (Number.isNaN(date.getTime()) || date < from || date >= to) continue;
      const bucket = bucketKey(cairoParts(date), grain);
      const entry = counts.get(bucket) ?? {};
      entry[key] = (entry[key] ?? 0) + 1;
      counts.set(bucket, entry);
    }
  }
  return bucketKeys(from, to, grain).map((bucket) => {
    const entry = counts.get(bucket) ?? {};
    const point: SeriesPoint = { label: bucketLabel(bucket, grain) };
    for (const key of keys) point[key] = entry[key] ?? 0;
    return point;
  });
}

/* ------------------------------------------------------------------ */
/* كاشات الملخص                                                        */
/* ------------------------------------------------------------------ */

export type SubjectCount = { subject: string; count: number };

export async function bankSubjectsCache(
  admin: Admin
): Promise<{ rows: SubjectCount[]; total: number; computedAt: string | null; error: boolean }> {
  try {
    const { data, error } = await table(admin, "bank_subjects_cache")
      .select("subject, count, computed_at")
      .order("count", { ascending: false })
      .abortSignal(ownerTimeout());
    if (error || !data) return { rows: [], total: 0, computedAt: null, error: true };
    // الكاش ببُعد الصف من هجرة 062: صف لكل (مادة، صف، نظام، شعبة)،
    // ولوحة المالك بتجمع المادة عبر الصفوف زي ما كانت.
    const bySubject = new Map<string, number>();
    for (const row of data as { subject: string; count: number; computed_at: string }[]) {
      bySubject.set(row.subject, (bySubject.get(row.subject) ?? 0) + (Number(row.count) || 0));
    }
    const rows = [...bySubject.entries()]
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => b.count - a.count);
    const computedAt =
      (data as { computed_at: string }[]).reduce<string | null>(
        (latest, row) => (!latest || row.computed_at > latest ? row.computed_at : latest),
        null
      ) ?? null;
    return { rows, total: rows.reduce((sum, row) => sum + row.count, 0), computedAt, error: false };
  } catch {
    return { rows: [], total: 0, computedAt: null, error: true };
  }
}

export async function printableCache(
  admin: Admin
): Promise<{ printable: number; waiting: number; computedAt: string | null; error: boolean; empty: boolean }> {
  try {
    // gate_open=false هي بوابة الطالب العادي الحالية (BOOKS_GATE='owner').
    const { data, error } = await table(admin, "printable_counts_cache")
      .select("printable, waiting, computed_at")
      .eq("gate_open", false)
      .abortSignal(ownerTimeout());
    if (error || !data) return { printable: 0, waiting: 0, computedAt: null, error: true, empty: false };
    const rows = data as { printable: number; waiting: number; computed_at: string }[];
    return {
      printable: rows.reduce((sum, row) => sum + (Number(row.printable) || 0), 0),
      waiting: rows.reduce((sum, row) => sum + (Number(row.waiting) || 0), 0),
      computedAt: rows.reduce<string | null>(
        (latest, row) => (!latest || row.computed_at > latest ? row.computed_at : latest),
        null
      ),
      error: false,
      empty: rows.length === 0,
    };
  } catch {
    return { printable: 0, waiting: 0, computedAt: null, error: true, empty: false };
  }
}
