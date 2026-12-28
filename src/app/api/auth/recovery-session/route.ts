import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  RECOVERY_PROOF_COOKIE,
  verifyRecoveryProof,
} from "@/lib/recovery-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * هل الجلسة الحالية جت من رابط استرداد اتحقق منه في /auth/confirm؟
 * صفحة تغيير كلمة السر بتسأل هنا قبل ما تفتح النموذج، فجلسة قائمة
 * لوحدها ما تكفيش. الإثبات كوكي httpOnly موقّعة ومربوطة بالمستخدم.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });

  const cookieStore = await cookies();
  const proof = cookieStore.get(RECOVERY_PROOF_COOKIE)?.value;
  const ok = verifyRecoveryProof(proof, user.id);
  return Response.json({ ok }, { status: ok ? 200 : 403 });
}

/** مسح الإثبات بعد تغيير كلمة السر أو عند رفض الرابط. */
export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.set(RECOVERY_PROOF_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return Response.json({ ok: true });
}
