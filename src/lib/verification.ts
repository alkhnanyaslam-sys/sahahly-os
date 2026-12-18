import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { mailerConfigured, sendMail } from "@/lib/mailer";

/** كود تأكيد البريد: ٦ أرقام، صلاحيته ١٠ دقايق، ٥ محاولات، وإعادة إرسال بعد دقيقة. */
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60 * 1000;
const TOKEN_TTL_MS = 60 * 60 * 1000;

export interface VerifyState {
  hash: string;
  exp: string;
  tries: number;
  sent_at: string;
}

function secret(): string {
  return process.env.INTERNAL_API_SECRET ?? "nazemly-verify";
}

/**
 * التحقق بالكود بيشتغل بس لما يكون فيه مزوّد بريد مضبوط ومتغيّر EMAIL_VERIFICATION=on.
 * من غيرهم الحساب بيتعمل مؤكد زي الأول، عشان مفيش حد يتقفل بره حسابه.
 */
export function verificationEnabled(): boolean {
  return process.env.EMAIL_VERIFICATION === "on" && mailerConfigured();
}

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCode(code: string, userId: string): string {
  return createHash("sha256").update(`${code.trim()}:${userId}:${secret()}`).digest("hex");
}

export function freshState(code: string, userId: string): VerifyState {
  return {
    hash: hashCode(code, userId),
    exp: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    tries: 0,
    sent_at: new Date().toISOString(),
  };
}

export function codeMatches(
  code: string,
  userId: string,
  state: VerifyState | null | undefined
): boolean {
  if (!state?.hash) return false;
  const given = Buffer.from(hashCode(code, userId), "hex");
  const stored = Buffer.from(state.hash, "hex");
  if (given.length !== stored.length) return false;
  return timingSafeEqual(given, stored);
}

export function stateExpired(state: VerifyState): boolean {
  const at = Date.parse(state.exp);
  return !Number.isFinite(at) || at < Date.now();
}

export function canResend(state: VerifyState | null | undefined): boolean {
  if (!state?.sent_at) return true;
  const at = Date.parse(state.sent_at);
  return !Number.isFinite(at) || Date.now() - at >= RESEND_COOLDOWN_MS;
}

/** توكن موقّع بيربط صفحة الكود بالحساب، من غير ما نكشف قائمة الحسابات. */
export function signVerifyToken(userId: string): string {
  const body = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS })
  ).toString("base64url");
  const sig = createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readVerifyToken(token: string): string | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

export function readVerifyState(appMetadata: Record<string, unknown> | null | undefined): VerifyState | null {
  const raw = appMetadata?.verify;
  if (!raw || typeof raw !== "object") return null;
  const state = raw as Partial<VerifyState>;
  if (typeof state.hash !== "string" || typeof state.exp !== "string") return null;
  return {
    hash: state.hash,
    exp: state.exp,
    tries: typeof state.tries === "number" ? state.tries : 0,
    sent_at: typeof state.sent_at === "string" ? state.sent_at : "",
  };
}

export async function sendCodeMail(to: string, code: string, name?: string): Promise<void> {
  const greeting = name ? `أهلًا ${name}،` : "أهلًا،";
  await sendMail({
    to,
    subject: `كود تأكيد بريدك في نظملي: ${code}`,
    text: `${greeting}\n\nكود تأكيد بريدك في نظملي هو: ${code}\nالكود صالح ١٠ دقايق. لو مش انت اللي طلبت ده، اتجاهل الرسالة.`,
    html: `<div dir="rtl" style="font-family:system-ui,Segoe UI,Tahoma,sans-serif;line-height:1.9;color:#0f172a">
  <p>${greeting}</p>
  <p>كود تأكيد بريدك في <strong>نظملي</strong>:</p>
  <p style="font-size:34px;font-weight:800;letter-spacing:10px;margin:18px 0">${code}</p>
  <p style="color:#475569">الكود صالح ١٠ دقايق. لو مش انت اللي طلبت ده، اتجاهل الرسالة.</p>
</div>`,
  });
}
