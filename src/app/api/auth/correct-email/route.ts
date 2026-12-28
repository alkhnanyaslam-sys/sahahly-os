import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import {
  canResend,
  freshState,
  generateCode,
  readVerifyState,
  readVerifyToken,
  sendCodeMail,
} from "@/lib/verification";

export const runtime = "nodejs";

/**
 * تصحيح الإيميل لحساب لسه ما اتأكدش.
 *
 * اللي بيكتب إيميله غلط بيفضل عالق: الكود بيروح لعنوان مش موجود، والحساب
 * بيفضل موجود على العنوان الغلط للأبد. الطريق ده بيسمح له يكتب الإيميل الصح،
 * بنغيّره على نفس الحساب، وبنبعت كود جديد — بدل ما يتقاله بص في صندوق
 * وارد مش هيوصله منه حاجة.
 */
const bodySchema = z.object({
  token: z.string().min(10).max(2000),
  email: z.string().trim().toLowerCase().email().max(254),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "الإيميل مش مظبوط." }, { status: 400 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("correct-email", ip, 10 * 60, 6))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const userId = readVerifyToken(parsed.data.token);
  if (!userId) {
    return Response.json(
      { error: "الصفحة دي انتهت صلاحيتها. اعمل الحساب تاني بالإيميل الصح." },
      { status: 400 }
    );
  }

  if (!(await allowRequest("correct-email-account", userId, 3600, 6))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const admin = createAdminClient();
  const { data: found, error: readError } = await admin.auth.admin.getUserById(userId);
  if (readError || !found?.user) {
    return Response.json({ error: "مقدرناش نلاقي الحساب. اعمل الحساب تاني." }, { status: 404 });
  }
  const user = found.user;
  if (user.email_confirmed_at) {
    return Response.json({ error: "الحساب ده اتأكد خلاص. ادخل بيه عادي." }, { status: 409 });
  }

  const state = readVerifyState(user.app_metadata as Record<string, unknown>);
  if (!canResend(state)) {
    return Response.json({ error: "استنى شوية قبل ما تبعت كود جديد." }, { status: 429 });
  }

  const email = parsed.data.email;
  if (email === (user.email ?? "").toLowerCase()) {
    return Response.json({ error: "ده نفس الإيميل اللي بعتنا عليه. اكتب الإيميل الصح." }, { status: 400 });
  }

  const code = generateCode();
  const next = freshState(code, user.id);

  // تغيير العنوان على نفس الحساب قبل إرسال الكود، عشان الكود يروح للمكان الصح.
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    email,
    email_confirm: false,
    app_metadata: { ...(user.app_metadata ?? {}), verify: next },
  });
  if (updateError) {
    return Response.json(
      { error: "الإيميل ده مش متاح. جرّب إيميل تاني." },
      { status: 409 }
    );
  }

  try {
    await sendCodeMail(email, code, (user.user_metadata?.name as string) || undefined);
  } catch (err) {
    // الإيميل اتغير فعلًا؛ اللي فشل هو إرسال الكود بس.
    if (isMailQuotaExhausted(err)) {
      return Response.json(
        { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED", email },
        { status: 503 }
      );
    }
    return Response.json(
      { error: "الإيميل اتغيّر بس مقدرناش نبعت الكود. جرّب «ابعت كود جديد»." },
      { status: 502 }
    );
  }

  return Response.json({ ok: true, email });
}
