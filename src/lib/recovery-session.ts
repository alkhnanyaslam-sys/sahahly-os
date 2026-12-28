import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * إثبات إن الجلسة الحالية جت من رابط استرداد فعلًا، لا جلسة قائمة.
 *
 * صفحة تغيير كلمة السر كانت بتقبل أي جلسة مفتوحة كأنها جاية من رابط
 * الاسترداد، فأي حد قعد على متصفح مفتوح يقدر يبدّل كلمة السر من غير
 * الحالية. مسار /auth/confirm بعد ما يتحقق من رابط الاسترداد بيحط
 * الكوكي الموقّعة دي (10 دقايق، مربوطة بمعرّف المستخدم)، والصفحة
 * ما بتفتحش نموذج كلمة السر الجديدة إلا بيها أو برابط استرداد
 * استُهلك في نفس الزيارة (هاش type=recovery أو كود PKCE).
 */
export const RECOVERY_PROOF_COOKIE = "nazemly_recovery_proof";
export const RECOVERY_PROOF_TTL_SECONDS = 10 * 60;

function secret(): string {
  const value = process.env.INTERNAL_API_SECRET ?? "";
  if (value.length < 32) {
    throw new Error(
      "INTERNAL_API_SECRET غير مضبوط أو قصير: إثبات الاسترداد ما ينفعش يتوقّع بلا سرّ."
    );
  }
  return value;
}

function sign(userId: string, expiresAt: number): string {
  return createHmac("sha256", secret())
    .update(`recovery-proof:${userId}:${expiresAt}`)
    .digest("base64url");
}

export function issueRecoveryProof(
  userId: string,
  nowMs: number = Date.now()
): string {
  const expiresAt = Math.floor(nowMs / 1000) + RECOVERY_PROOF_TTL_SECONDS;
  return `${expiresAt}.${sign(userId, expiresAt)}`;
}

export function verifyRecoveryProof(
  token: string | null | undefined,
  userId: string,
  nowMs: number = Date.now()
): boolean {
  if (!token || !userId) return false;
  const [expiresRaw, signature] = token.split(".");
  const expiresAt = Number(expiresRaw);
  if (!signature || !Number.isFinite(expiresAt)) return false;
  if (expiresAt * 1000 <= nowMs) return false;
  let expected: string;
  try {
    expected = sign(userId, expiresAt);
  } catch {
    return false;
  }
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
