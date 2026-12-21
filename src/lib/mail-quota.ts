/**
 * عدّاد البريد اليومي لكل حساب Gmail + التبديل بين الحسابات.
 *
 * القاعدة اللي بتحكم الملف ده:
 *   - العدّاد لو وقع أو مش مضبوط، الإرسال بيكمل (fail-open على العدّاد).
 *   - الحد نفسه لو خلص على الحسابين، الإرسال بيتقفل برسالة مفهومة (fail-closed على الحد).
 *
 * يعني عمر ما حساب جديد بيتقفل لأن الجدول مش موجود.
 */

/** الرسالة اللي بتظهر للمستخدم لما الحسابين يخلصوا. مش ٥٠٠ ولا صفحة خطأ. */
export const MAIL_QUOTA_MESSAGE = "عذرًا، مش قادرين نسجّل الآن — جرّب بكرة.";

export class MailQuotaExhaustedError extends Error {
  readonly code = "MAIL_QUOTA_EXHAUSTED";
  constructor() {
    super(MAIL_QUOTA_MESSAGE);
    this.name = "MailQuotaExhaustedError";
  }
}

export function isMailQuotaExhausted(err: unknown): err is MailQuotaExhaustedError {
  return (
    err instanceof MailQuotaExhaustedError ||
    (typeof err === "object" &&
      err !== null &&
      (err as { code?: unknown }).code === "MAIL_QUOTA_EXHAUSTED")
  );
}

/** الحد اليومي لحساب واحد. الحساب الشخصي ٥٠٠ مستلم في اليوم. */
export function dailyLimit(override?: string): number {
  const raw = Number(override ?? process.env.MAIL_DAILY_LIMIT ?? 500);
  if (!Number.isFinite(raw) || raw <= 0) return 500;
  return Math.floor(raw);
}

/**
 * مفتاح اليوم بتوقيت المحيط الهادي (مش القاهرة) — جوجل بتعدّ بيوم المحيط الهادي،
 * والعدّاد لازم يقفل ويفتح مع نفس اللحظة اللي جوجل بتقفل وبتفتح فيها.
 */
export function pacificDayKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  if (!year || !month || !day) {
    // لو Intl وقع لأي سبب، نكمّل النهاردة بتوقيت UTC بدل ما نمنع الإرسال.
    return now.toISOString().slice(0, 10);
  }
  return `${year}-${month}-${day}`;
}

/** نتيجة حجز مكان: ok = اتحجز، full = الحد خلص، unknown = العدّاد نفسه مش شغال. */
export type ClaimResult = "ok" | "full" | "unknown";

const RPC_TIMEOUT_MS = 2500;

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`[mail-quota] ${fn} ردّ بـ ${response.status} — بنكمّل بدون عدّاد.`);
      return null;
    }
    // الدوال اللي بترجع void بترد 204 من غير جسم — ده نجاح مش فشل.
    const raw = await response.text();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[mail-quota] ${fn} وقع (${message}) — بنكمّل بدون عدّاد.`);
    return null;
  }
}

/**
 * بيحجز مكان لرسالة قبل ما تتبعت. الحجز نفسه atomic في الداتابيز،
 * فطلبات متزامنة مش بتعدّي الحد.
 */
export async function claimSlot(
  day: string,
  account: string,
  limit: number,
  count: number
): Promise<ClaimResult> {
  const result = await rpc<boolean>("mail_quota_claim", {
    p_day: day,
    p_account: account,
    p_limit: limit,
    p_count: count,
  });
  if (result === null || result === undefined) return "unknown";
  return result ? "ok" : "full";
}

/** رجوع الحجز لما الإرسال فشل لسبب مش حد يومي. */
export async function releaseSlot(day: string, account: string, count: number): Promise<void> {
  await rpc<null>("mail_quota_release", { p_day: day, p_account: account, p_count: count });
}

/** جوجل رفضت لأن الحد خلص: نقفل عدّاد الحساب النهاردة. */
export async function saturateSlot(day: string, account: string, limit: number): Promise<void> {
  await rpc<null>("mail_quota_saturate", {
    p_day: day,
    p_account: account,
    p_limit: limit,
  });
}
