import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getPlatformSettings, REGISTRATION_CLOSED_MESSAGE } from "@/lib/platform-settings";
import { allowRequest } from "@/lib/rate-limit";
import { normalizeEgyptPhone, subjectLabel } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * دخول Google للمدرس: اختيار الحساب في Google وبس، بلا كود تحقق
 * ولا تعيين كلمة سر.
 * - start: جلسة Google + سجل مدرس قائم → دخول على طول.
 * - complete: حساب Google جديد → إنشاء سجل المدرس (اسم/مادة/هاتف)
 *   بتجربة المنصة ثم دخول على طول. حساب طالب قائم بيترفض صراحة.
 * مزوّد Google نفسه لازم يتفعّل في Supabase Auth؛ هنا مفيش نجاح وهمي.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("complete"),
    name: z.string().trim().min(2).max(80),
    subject: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(8).max(20),
  }),
]);

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("teacher-google-verify", ip, 10 * 60, 20))) {
    return fail("محاولات كثيرة. حاول لاحقًا.", 429);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail("الطلب مش مظبوط. جرّب تاني.", 400);

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return fail("لازم تسجّل دخول الأول.", 401);

  const hasGoogle = (user.identities ?? []).some(
    (identity) => identity.provider === "google"
  );
  if (!hasGoogle) {
    return fail("الحساب ده مش مربوط بـGoogle. ادخل ببريدك وكلمة السر عادي.", 400, "not_google");
  }
  if (!user.email) return fail("حساب Google ده بلا بريد ظاهر.", 400);

  const admin = createAdminClient();

  async function clearPending() {
    await admin.auth.admin.updateUserById(user!.id, {
      app_metadata: {
        ...(user!.app_metadata ?? {}),
        google_pending: false,
        google_verify: null,
        google_verified_at: new Date().toISOString(),
      },
    });
    return Response.json({ ok: true, email: user!.email });
  }

  if (parsed.data.action === "start" || parsed.data.action === "complete") {
    const [{ data: teacher }, { data: studentProfile }] = await Promise.all([
      admin.from("teachers").select("id, name").eq("id", user.id).maybeSingle(),
      admin.from("student_profiles").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (studentProfile && !teacher) {
      return fail("ده حساب طالب، مش مدرس. ادخل من بوابة الطالب.", 409, "student_account");
    }
    if (teacher) {
      return clearPending();
    }
    if (parsed.data.action === "start") {
      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : typeof user.user_metadata?.name === "string"
            ? user.user_metadata.name
            : "";
      return Response.json({
        ok: true,
        needs_profile: true,
        email: user.email,
        name: metaName,
      });
    }
    // complete: إنشاء سجل المدرس لحساب Google الجديد.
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
    const trialEndsAt = new Date(
      Date.now() + settings.trialDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const { error: insertError } = await admin.from("teachers").insert({
      id: user.id,
      name: parsed.data.name,
      subject: subjectLabel(parsed.data.subject),
      phone,
      subscription_status: "trial",
      trial_ends_at: trialEndsAt,
    });
    if (insertError) return fail("مقدرناش نعمل سجل المدرس. جرّب تاني.", 500);
    return clearPending();
  }

  return fail("الطلب مش مظبوط. جرّب تاني.", 400);
}
