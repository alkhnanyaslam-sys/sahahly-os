import { firstZodError } from "@/lib/validation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import {
  MAX_CODE_ATTEMPTS,
  codeMatches,
  readVerifyState,
  readVerifyToken,
  stateExpired,
} from "@/lib/verification";

export const runtime = "nodejs";

const bodySchema = z.object({
  token: z.string().min(10).max(2000),
  code: z.string().trim().regex(/^\d{6}$/, "الكود 6 أرقام."),
});

/** تأكيد البريد بكود الـ6 أرقام اللي وصله، وبعدها بس الحساب يشتغل. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "الكود مش مظبوط.") },
      { status: 400 }
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("verify-email", ip, 10 * 60, 20))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const userId = readVerifyToken(parsed.data.token);
  if (!userId) {
    return Response.json(
      { error: "الصفحة دي انتهت صلاحيتها. سجّل تاني عشان نبعت كود جديد." },
      { status: 400 }
    );
  }

  // عدّاد المحاولات في app_metadata قراءة-ثم-كتابة: طلبات متوازية كلها
  // بتقرأ tries=0 قبل ما أي واحدة تكتب، فحدّ الخمس محاولات بيتلغي
  // عمليًا وتخمين الكود (6 أرقام) بيبقى بلا سقف من عناوين موزعة.
  // العدّاد الذرّي في قاعدة البيانات لكل حساب هو السقف الحقيقي.
  if (!(await allowRequest("verify-email-account", userId, 10 * 60, 12))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const admin = createAdminClient();
  const { data: found, error: readError } = await admin.auth.admin.getUserById(userId);
  if (readError || !found?.user) {
    return Response.json({ error: "مقدرناش نلاقي الحساب. جرّب تسجل تاني." }, { status: 404 });
  }

  const user = found.user;
  if (user.email_confirmed_at) {
    return Response.json({ ok: true, already: true });
  }

  const state = readVerifyState(user.app_metadata as Record<string, unknown>);
  if (!state) {
    return Response.json(
      { error: "مفيش كود منتظر للحساب ده. اطلب كود جديد." },
      { status: 400 }
    );
  }
  if (stateExpired(state)) {
    return Response.json(
      { error: "الكود انتهت صلاحيته. اطلب كود جديد." },
      { status: 400 }
    );
  }
  if (state.tries >= MAX_CODE_ATTEMPTS) {
    return Response.json(
      { error: "محاولات كتير على الكود ده. اطلب كود جديد." },
      { status: 429 }
    );
  }

  if (!codeMatches(parsed.data.code, user.id, state)) {
    const next = { ...state, tries: state.tries + 1 };
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...(user.app_metadata ?? {}), verify: next },
    });
    const left = Math.max(MAX_CODE_ATTEMPTS - next.tries, 0);
    return Response.json(
      {
        error:
          left > 0
            ? `الكود مش مظبوط. فاضل ${left} محاولات.`
            : "محاولات كتير على الكود ده. اطلب كود جديد.",
      },
      { status: 400 }
    );
  }

  const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, {
    email_confirm: true,
    app_metadata: { ...(user.app_metadata ?? {}), verify: null },
  });

  if (confirmError) {
    return Response.json({ error: "مقدرناش نأكد الحساب. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true });
}
