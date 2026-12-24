import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getPlatformSettings, REGISTRATION_CLOSED_MESSAGE } from "@/lib/platform-settings";
import { normalizeEgyptPhone, subjectLabel } from "@/lib/utils";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * إكمال سجل المدرس (المادة والهاتف) في خطوة الجاهزية بعد إنشاء
 * الحساب وتأكيد البريد — نفس منطق إنشاء سجل مدرس Google القائم،
 * لحساب البريد اللي اتعمل بخطوة الديمو الأولى (اسم/بريد/كلمة سر).
 * بلا تغيير schema: أعمدة teachers NOT NULL فالسجل بيتنشأ هنا
 * كاملًا مرة واحدة، وبفترة التجربة من إعدادات المنصة.
 */
const bodySchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  subject: z.string().trim().min(2, "اكتب المادة.").max(100),
  phone: z.string().trim().min(8).max(20),
});

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("teacher-complete-profile", ip, 10 * 60, 20))) {
    return fail("محاولات كتير. حاول لاحقًا.", 429);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return fail("البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني.", 400);
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return fail("لازم تسجّل دخول الأول.", 401);
  if (!user.email_confirmed_at) {
    return fail("أكّد بريدك بالكود الأول، وبعدين كمّل بياناتك.", 403, "email_unconfirmed");
  }

  const admin = createAdminClient();
  const [{ data: teacher }, { data: studentProfile }] = await Promise.all([
    admin.from("teachers").select("id").eq("id", user.id).maybeSingle(),
    admin.from("student_profiles").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  if (teacher) return Response.json({ ok: true, already_complete: true });
  if (studentProfile) {
    return fail("ده حساب طالب، مش مدرس. ادخل من بوابة الطالب.", 409, "student_account");
  }

  const settings = await getPlatformSettings();
  if (!settings.registrationEnabled) {
    return fail(REGISTRATION_CLOSED_MESSAGE, 403, "REGISTRATION_CLOSED");
  }

  const phone = normalizeEgyptPhone(parsed.data.phone);
  if (!phone) return fail("رقم الهاتف مش صح. اكتبه بالأرقام زي 01012345678.", 400);

  const { data: existingPhone } = await admin
    .from("teachers")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();
  if (existingPhone) return fail("رقم الهاتف مسجّل بحساب آخر.", 409);

  const metaName =
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name : "";
  const name = (parsed.data.name ?? metaName).trim();
  if (name.length < 2) return fail("اكتب اسمك.", 400);

  const trialEndsAt = new Date(
    Date.now() + settings.trialDays * 24 * 60 * 60 * 1000
  ).toISOString();
  const { error: insertError } = await admin.from("teachers").insert({
    id: user.id,
    name,
    subject: subjectLabel(parsed.data.subject),
    phone,
    subscription_status: "trial",
    trial_ends_at: trialEndsAt,
  });
  if (insertError) return fail("مقدرناش نعمل سجل المدرس. جرّب تاني.", 500);

  return Response.json({ ok: true, complete: true });
}
