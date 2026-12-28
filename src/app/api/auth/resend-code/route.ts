import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import {
  RESEND_COOLDOWN_MS,
  canResend,
  freshState,
  generateCode,
  readVerifyState,
  readVerifyToken,
  sendCodeMail,
} from "@/lib/verification";

export const runtime = "nodejs";

const bodySchema = z.object({ token: z.string().min(10).max(2000) });

/** إعادة إرسال كود التأكيد، بعد دقيقة على الأقل من الكود اللي قبله. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "الصفحة دي انتهت صلاحيتها. سجّل تاني." }, { status: 400 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("resend-code", ip, 10 * 60, 10))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const userId = readVerifyToken(parsed.data.token);
  if (!userId) {
    return Response.json(
      { error: "الصفحة دي انتهت صلاحيتها. سجّل تاني عشان نبعت كود جديد." },
      { status: 400 }
    );
  }

  // سقف لكل حساب فوق تهدئة الدقيقة: التوكن في إيد أي حد سجّل ببريد
  // غيره، وبلا سقف يقدر يغرقه أكوادًا ويصفّر محاولات التخمين كل دقيقة.
  if (!(await allowRequest("resend-code-account", userId, 3600, 6))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const admin = createAdminClient();
  const { data: found, error: readError } = await admin.auth.admin.getUserById(userId);
  if (readError || !found?.user?.email) {
    return Response.json({ error: "مقدرناش نلاقي الحساب. جرّب تسجل تاني." }, { status: 404 });
  }

  const user = found.user;
  const email = user.email;
  if (!email) {
    return Response.json({ error: "مقدرناش نلاقي بريد الحساب." }, { status: 404 });
  }
  if (user.email_confirmed_at) {
    return Response.json({ ok: true, already: true });
  }

  const state = readVerifyState(user.app_metadata as Record<string, unknown>);
  if (!canResend(state)) {
    const wait = Math.ceil(
      (RESEND_COOLDOWN_MS - (Date.now() - Date.parse(state!.sent_at))) / 1000
    );
    return Response.json(
      { error: `استنى ${Math.max(wait, 1)} ثانية قبل ما تطلب كود جديد.` },
      { status: 429 }
    );
  }

  const code = generateCode();
  const next = freshState(code, user.id);

  try {
    await sendCodeMail(email, code, (user.user_metadata?.name as string) || undefined);
  } catch (err) {
    if (isMailQuotaExhausted(err)) {
      return Response.json(
        { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED" },
        { status: 503 }
      );
    }
    return Response.json(
      { error: "مقدرناش نبعت الكود دلوقتي. جرّب تاني بعد شوية." },
      { status: 502 }
    );
  }

  const { error: saveError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...(user.app_metadata ?? {}), verify: next },
  });
  if (saveError) {
    return Response.json(
      { error: "بعتنا الكود بس مقدرناش نحفظه. اطلب كود جديد بعد دقيقة." },
      { status: 502 }
    );
  }

  return Response.json({ ok: true });
}
