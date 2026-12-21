import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { verificationEnabled } from "@/lib/verification";
import { z } from "zod";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * حساب طالب قديم اتعمل قبل ما نشيل خطوة كود البريد، فبقى بريده «مش متأكد»
 * ومش قادر يدخل أبدًا: مفيش كود بيتبعت، وإعادة التسجيل بنفس البريد بترفض.
 *
 * الحل: كلمة السر الصح هي الإثبات. لو الإيميل وكلمة السر صح والمشكلة الوحيدة
 * إن البريد مش متأكد، بنأكّده وبنكمّل الدخول. لو كلمة السر غلط، مفيش أي تأكيد.
 */
const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط.").max(254),
  password: z.string().min(1, "اكتب كلمة السر.").max(100),
});

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("student-confirm-email", ip, 10 * 60, 10))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  // لما التحقق بالبريد يبقى شغال، كلمة السر لوحدها مش إثبات إن صاحب الحساب
  // مالك البريد: الباب ده كان بيأكّد أي حساب بكلمة السر، وده بيلغي معنى الكود.
  // الباب بيفضل مفتوح بس لما التحقق مقفول، عشان الحسابات القديمة ما تتقفلش.
  if (verificationEnabled()) {
    return Response.json(
      { error: "بريدك محتاج كود التأكيد. اطلب كود جديد واكتبه عشان تكمّل." },
      { status: 403 }
    );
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

  // كلمة السر صح لكن البريد مش متأكد: دي الحالة الوحيدة اللي بنأكّد فيها.
  const notConfirmed =
    error?.message?.toLowerCase().includes("not confirmed") ?? false;
  if (error && !notConfirmed) {
    return Response.json({ error: "الإيميل أو كلمة السر مش صح." }, { status: 401 });
  }

  // سوبابيز ما بترجّعش المستخدم لما البريد يكون مش متأكد، فبندوّر عليه بالإيميل.
  let userId = data?.user?.id ?? null;
  if (!userId) {
    const adminForLookup = createAdminClient();
    const { data: list } = await adminForLookup.auth.admin.listUsers({ page: 1, perPage: 200 });
    const match = (list?.users ?? []).find(
      (user) => (user.email ?? "").toLowerCase() === parsed.data.email
    );
    userId = match?.id ?? null;
  }

  if (!userId) {
    return Response.json({ error: "الإيميل أو كلمة السر مش صح." }, { status: 401 });
  }

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("student_profiles")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!profile) {
    return Response.json({ error: "الحساب ده مش حساب طالب." }, { status: 403 });
  }

  const { error: confirmError } = await admin.auth.admin.updateUserById(userId, {
    email_confirm: true,
  });

  if (confirmError) {
    return Response.json({ error: "مقدرناش نأكد الحساب. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true });
}
