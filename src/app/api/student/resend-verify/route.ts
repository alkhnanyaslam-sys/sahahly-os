import { z } from "zod";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { firstZodError } from "@/lib/validation";
import {
  RESEND_COOLDOWN_MS,
  canResend,
  freshState,
  generateCode,
  readVerifyState,
  sendCodeMail,
  signVerifyToken,
  verificationEnabled,
} from "@/lib/verification";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط.").max(254),
  password: z.string().min(1, "اكتب كلمة السر.").max(100),
});

/**
 * طالب عنده حساب بس بريده لسه مش متأكد، ووقف على شاشة الدخول من غير توكن.
 * كلمة السر الصح هي الإثبات إنه صاحب الحساب، وبعدها بنبعتله كود جديد
 * وبنديله توكن يوديه على شاشة الكود.
 *
 * الباب ده مش بيأكّد الحساب: بيبعت كود بس. التأكيد نفسه محتاج الكود.
 */
export async function POST(request: Request) {
  if (!verificationEnabled()) {
    return Response.json(
      { error: "التحقق بالبريد مقفول. ادخل ببريدك وكلمة السر عادي." },
      { status: 400 }
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("student-resend-verify", ip, 10 * 60, 10))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة.") },
      { status: 400 }
    );
  }

  const anon = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data, error } = await anon.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  const notConfirmed = error?.message?.toLowerCase().includes("not confirmed") ?? false;
  if (error && !notConfirmed) {
    return Response.json({ error: "الإيميل أو كلمة السر مش صح." }, { status: 401 });
  }

  const admin = createAdminClient();

  let user = data?.user ?? null;
  if (!user) {
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    user =
      (list?.users ?? []).find(
        (candidate) => (candidate.email ?? "").toLowerCase() === parsed.data.email
      ) ?? null;
  }

  if (!user) {
    return Response.json({ error: "الإيميل أو كلمة السر مش صح." }, { status: 401 });
  }

  if (user.email_confirmed_at) {
    return Response.json(
      { error: "بريدك متأكد بالفعل. ادخل ببريدك وكلمة السر." },
      { status: 400 }
    );
  }

  const state = readVerifyState(user.app_metadata ?? null);
  if (!canResend(state)) {
    const sentAt = state?.sent_at ? Date.parse(state.sent_at) : 0;
    const waitMs = Math.max(0, RESEND_COOLDOWN_MS - (Date.now() - sentAt));
    return Response.json(
      {
        error: `استنى ${Math.ceil(waitMs / 1000)} ثانية قبل ما تطلب كود جديد.`,
        retry_after_seconds: Math.ceil(waitMs / 1000),
      },
      { status: 429 }
    );
  }

  const code = generateCode();
  try {
    await sendCodeMail(parsed.data.email, code, user.user_metadata?.name as string | undefined);
  } catch {
    return Response.json(
      { error: "مقدرناش نبعت الكود دلوقتي. جرّب تاني بعد شوية." },
      { status: 502 }
    );
  }

  await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...(user.app_metadata ?? {}), verify: freshState(code, user.id) },
  });

  return Response.json({
    ok: true,
    email: parsed.data.email,
    verify_token: signVerifyToken(user.id),
  });
}
