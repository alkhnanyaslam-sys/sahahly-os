import crypto from "node:crypto";

/**
 * كود حضور متجدد: توكن موقّع HMAC-SHA256 بنافذة زمنية 15 ثانية.
 * الصيغة: NZ1.<studentId>.<window>.<sig>
 * - studentId هو معرّف صف الطالب عند المدرس (students.id).
 * - window = floor(epochSeconds / 15).
 * - sig أول 16 بايت من HMAC بصيغة base64url.
 * الصورة الملتقطة للكود تموت بعد نافذتين على الأكثر (≤30 ثانية)،
 * فتصوير كود زميل وبعته لحد غايب ما ينفعش.
 * السر هو INTERNAL_API_SECRET الموجود أصلًا على الخادم (نفس نمط
 * src/lib/contest/otp.ts): من غير سر قوي مفيش توكن، ومفيش fallback ضعيف.
 */

export const ATTENDANCE_QR_WINDOW_SECONDS = 15;

const TOKEN_PREFIX = "NZ1";
const SIG_BYTES = 16;

function qrSecret(): string {
  const secret = process.env.INTERNAL_API_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error(
      "INTERNAL_API_SECRET غير مضبوط أو قصير: كود الحضور المتجدد ما ينفعش يتصدر بلا سرّ."
    );
  }
  return secret;
}

/** هل إصدار/فحص التوكن متاح أصلًا على الخادم ده؟ */
export function attendanceQrConfigured(): boolean {
  return (process.env.INTERNAL_API_SECRET ?? "").length >= 32;
}

export function attendanceQrWindow(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / ATTENDANCE_QR_WINDOW_SECONDS);
}

/** لحظة نهاية النافذة الحالية (epoch ms) عشان عدّاد الواجهة يزامن الخادم. */
export function attendanceQrWindowEndsAt(nowMs: number = Date.now()): number {
  return (attendanceQrWindow(nowMs) + 1) * ATTENDANCE_QR_WINDOW_SECONDS * 1000;
}

function sign(studentId: string, window: number): Buffer {
  return crypto
    .createHmac("sha256", qrSecret())
    .update(`${TOKEN_PREFIX}.${studentId}.${window}`)
    .digest()
    .subarray(0, SIG_BYTES);
}

export function issueAttendanceQrToken(
  studentId: string,
  nowMs: number = Date.now()
): string {
  const window = attendanceQrWindow(nowMs);
  const sig = sign(studentId, window).toString("base64url");
  return `${TOKEN_PREFIX}.${studentId}.${window}.${sig}`;
}

export function isAttendanceQrToken(value: string): boolean {
  return value.startsWith(`${TOKEN_PREFIX}.`);
}

export type AttendanceQrVerifyResult =
  | { ok: true; studentId: string }
  | { ok: false; reason: "expired" | "invalid" };

/**
 * يقبل النافذة الحالية والسابقة فقط (تسامح انحراف ساعة/مسح على الحد).
 * توقيع صح لنافذة أقدم = منتهٍ؛ أي حاجة تانية = غير صالح.
 */
export function verifyAttendanceQrToken(
  token: string,
  nowMs: number = Date.now()
): AttendanceQrVerifyResult {
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== TOKEN_PREFIX) {
    return { ok: false, reason: "invalid" };
  }
  const [, studentId, windowRaw, sigRaw] = parts;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      studentId
    ) ||
    !/^\d{1,12}$/.test(windowRaw)
  ) {
    return { ok: false, reason: "invalid" };
  }
  const window = Number(windowRaw);
  const provided = Buffer.from(sigRaw, "base64url");
  if (provided.length !== SIG_BYTES) {
    return { ok: false, reason: "invalid" };
  }
  const expected = sign(studentId, window);
  if (!crypto.timingSafeEqual(expected, provided)) {
    return { ok: false, reason: "invalid" };
  }
  const current = attendanceQrWindow(nowMs);
  if (window === current || window === current - 1) {
    return { ok: true, studentId };
  }
  if (window < current - 1) {
    return { ok: false, reason: "expired" };
  }
  // نافذة مستقبلية بتوقيع صح: ساعة جهاز الطالب/الماسح مش مظبوطة أو عبث.
  return { ok: false, reason: "invalid" };
}
