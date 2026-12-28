import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  RECOVERY_PROOF_COOKIE,
  RECOVERY_PROOF_TTL_SECONDS,
  issueRecoveryProof,
} from "@/lib/recovery-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * نقطة الوصول لروابط البريد (إعادة تعيين كلمة المرور حاليًا).
 * تدعم الصيغتين:
 * - token_hash + type=recovery (قالب البريد المخصص في Supabase)
 * - code (صيغة PKCE الافتراضية)
 * ثم تحوّل إلى صفحة كتابة كلمة المرور الجديدة بجلسة صالحة.
 */
function safeNext(raw: string | null): string {
  // فحص البادئة وحده مش كفاية: `/\evil.com` و`/<TAB>/evil.com` بيعدّوا
  // `startsWith("/")` لكن محلّل URL بيحوّلهم لنطاق خارجي (تحويل مفتوح
  // بعد تبادل رابط الاسترداد). بنقبل مسارًا داخليًا نظيفًا بس: يبدأ بـ/
  // والحرف اللي بعده مش / ولا \ ولا أي حرف تحكم/مسافة، وبلا \ في أي مكان.
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(raw)
  ) {
    return "/reset-password";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  const supabase = await createClient();

  // بعد التحقق من رابط الاسترداد بنسيب إثباتًا موقّعًا قصير العمر:
  // صفحة كلمة السر الجديدة ما بتقبلش جلسة قائمة لوحدها، لازم تعرف إن
  // الجلسة دي جت من رابط استرداد اتحقق منه هنا (أو استُهلك عندها).
  async function redirectWithProof() {
    const response = NextResponse.redirect(new URL(next, origin));
    if (next === "/reset-password") {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        try {
          response.cookies.set(RECOVERY_PROOF_COOKIE, issueRecoveryProof(user.id), {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
            maxAge: RECOVERY_PROOF_TTL_SECONDS,
          });
        } catch {
          // بلا سرّ توقيع مفيش إثبات، والصفحة هتطلب رابطًا جديدًا
          // بدل ما تفتح على جلسة غير مثبتة المصدر.
        }
      }
    }
    return response;
  }

  if (tokenHash && type === "recovery") {
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });

    if (error) {
      return NextResponse.redirect(new URL("/forgot-password?error=expired", origin));
    }

    return redirectWithProof();
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      return NextResponse.redirect(new URL("/forgot-password?error=expired", origin));
    }

    return redirectWithProof();
  }

  // القالب الافتراضي بيرجّع التوكن في الهاش (مبيوصلش للسيرفر)، فبنحوّله لصفحة كلمة السر
  // الجديدة اللي بتقرا الهاش، ولو الرابط تالف هي اللي بتقول إنه منتهي.
  return NextResponse.redirect(new URL("/reset-password", origin));
}
