import { firstZodError } from "@/lib/validation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { getPlatformSettings, REGISTRATION_CLOSED_MESSAGE } from "@/lib/platform-settings";
import { normalizeEgyptPhone } from "@/lib/utils";
import { allowRequest } from "@/lib/rate-limit";
import { signupOptions } from "@/lib/signup-options";
import { recordAttribution } from "@/lib/growth-server";
import { isMailQuotaExhausted, MAIL_QUOTA_MESSAGE } from "@/lib/mail-quota";
import {
  freshState,
  generateCode,
  sendCodeMail,
  signVerifyToken,
  verificationEnabled,
} from "@/lib/verification";

export const runtime = "nodejs";

const uuid = z.string().uuid();

const signupSchema = z.object({
  // خطوة إنشاء الحساب الأولى زي الديمو بالظبط: اسم وبريد وكلمة سر
  // وبرومو اختياري. العمر ولغة الدراسة والواتساب والدولة حقول
  // حقيقية لازمة لملف الطالب، فبتتاخد في خطوة التأهيل اللاحقة
  // (نفس مسار حساب Google) من غير تغيير schema قاعدة البيانات.
  // لو وصلت هنا كاملة (توافق قديم) الملف بيتنشأ فورًا زي قبل كده.
  age: z.number().int().min(5).max(80).optional(),
  study_language: z.enum(["ar", "en", "fr", "de"]).optional(),
  // بلا خطوة اختيار مواد: المادة اختيارية لتوافق قديم، ومواد الصف
  // كلها بتفتح تلقائيًا بعد التأهيل.
  subject_id: uuid.nullable().optional(),
  full_name: z.string().trim().min(2, "الاسم قصير جدًا.").max(100),
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط.").max(254),
  password: z.string().min(8, "كلمة السر 8 حروف على الأقل.").max(100),
  whatsapp: z.string().trim().min(8, "رقم الواتساب مش مظبوط.").max(20).optional(),
  country: z.string().trim().min(2, "اختار الدولة.").max(60).optional(),
  system_id: uuid.nullable().optional(),
  stage_id: uuid.nullable().optional(),
  grade_id: uuid.nullable().optional(),
  track_id: uuid.nullable().optional(),
  current_term: z.enum(["term1","term2","full_year"]).optional(),
  referral_code: z.string().trim().max(24).optional(),
  acquisition_source: z.string().trim().max(40).optional(),
  utm_campaign: z.string().trim().max(80).optional(),
});

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  // التحقق من شكل الطلب قبل حدّ المعدّل (فحص إطلاق ٢٢ ديسمبر): حدّ
  // المعدّل على قاعدة مشبعة كان بيعلّق التسجيل >٣٥ ثانية قبل ما الطلب
  // يترفض أصلًا. الشكل الغلط بيترفض فورًا من غير لمس قاعدة البيانات.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("الطلب مش مظبوط. جرّب تاني.", 400);
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return fail(firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني."), 400);
  }
  const d = parsed.data;

  const settings = await getPlatformSettings();
  if (!settings.registrationEnabled) {
    return fail(REGISTRATION_CLOSED_MESSAGE, 403);
  }

  // أرقام الواتساب: المصرية تُنظَّف، وغيرها تُقبل كأرقام دولية.
  // الحقل اختياري في خطوة إنشاء الحساب وبيتكمل في التأهيل.
  const whatsapp = d.whatsapp
    ? normalizeEgyptPhone(d.whatsapp) ?? d.whatsapp.replace(/[^\d]/g, "")
    : null;
  if (whatsapp !== null && (whatsapp.length < 8 || whatsapp.length > 15)) {
    return fail("رقم الواتساب مش مظبوط.", 400);
  }
  const profileComplete = Boolean(
    d.age && d.study_language && whatsapp && d.country
  );

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  // حدّ دائم في قاعدة البيانات: 5 محاولات لكل IP كل 10 دقائق (بعد التحقق).
  if (!(await allowRequest("student-signup", ip, 10 * 60, 5))) {
    return fail("محاولات كثيرة. حاول لاحقًا.", 429);
  }

  const admin = createAdminClient();

  // التحقق المرجعي (مادة/صف/شعبة) من كاش الخيارات بدل ٤ استعلامات
  // متسلسلة على قاعدة مشبعة — نفس البيانات اللي الشاشة عرضتها.
  const options = await signupOptions();
  const subject = d.subject_id
    ? options.subjects.find((row) => row.id === d.subject_id) ?? null
    : null;
  // العربي والإنجليزي إلزاميين لكل طالب ثانوي عام مهما كانت لغة دراسته،
  // زي ما الشاشة بتعرضهم بالحرف.
  const alwaysAllowed = new Set(["اللغة العربية", "اللغة الإنجليزية", "English"]);
  if (
    d.subject_id &&
    (!subject ||
      (subject.language !== (d.study_language ?? "ar") && !alwaysAllowed.has(subject.name)))
  ) {
    return fail("المادة المختارة غير متاحة.", 400);
  }

  // المادة لازم تكون من مواد الصف (والشعبة لو الصف له شعب)، من subject_grades
  // المبنية على قرار الوزير 234 لسنة 2025. طالب أدبي مينفعش يختار الفيزياء
  // حتى لو بعت الطلب على طول للسيرفر.
  if (d.grade_id && d.subject_id) {
    const matches = options.subject_grades.some(
      (row) =>
        row.grade_id === d.grade_id &&
        row.subject_id === d.subject_id &&
        (d.track_id ? row.track_id === d.track_id : row.track_id === null)
    );
    if (!matches) {
      return fail("المادة دي مش من مواد صفك. اختار مادة من القائمة.", 400);
    }
  }

  // تحقق من تسلسل النظام > المرحلة > الصف > الشعبة (إن وُجدت)
  if (d.system_id && d.stage_id) {
    const stage = options.stages.find((row) => row.id === d.stage_id);
    if (!stage || stage.system_id !== d.system_id) return fail("النظام والمرحلة غير متطابقين.", 400);
  }
  if (d.grade_id) {
    const grade = options.grades.find((row) => row.id === d.grade_id);
    if (!grade || (d.stage_id && grade.stage_id !== d.stage_id)) {
      return fail("الصف المختار غير صحيح.", 400);
    }
    if (d.track_id) {
      const track = options.tracks.find(
        (row) => row.id === d.track_id && row.grade_id === d.grade_id
      );
      if (!track) return fail("الشعبة المختارة غير صحيحة.", 400);
    } else if (grade.has_tracks) {
      return fail("اختار الشعبة.", 400);
    }
  }

  const needsVerification = verificationEnabled();

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: d.email,
      password: d.password,
      // نفس منطق المدرس بالحرف: الإعداد EMAIL_VERIFICATION هو اللي بيحكم،
      // مش قيمة مكتوبة في الكود. لو التحقق شغال، الحساب يفضل غير مؤكد لحد
      // ما الطالب يكتب الكود اللي وصله؛ ولو مقفول، يدخل على طول زي الأول.
      email_confirm: !needsVerification,
      user_metadata: { name: d.full_name, role: "student", current_term: d.current_term ?? "full_year" },
    });

  if (createError || !created.user) {
    const msg = createError?.message?.toLowerCase() ?? "";
    if (msg.includes("already") || msg.includes("registered")) {
      return fail("هذا البريد مسجّل بالفعل.", 409);
    }
    return fail("مقدرناش نعمل الحساب. جرّب تاني.", 500);
  }

  // أعمدة الملف NOT NULL، فمن غير الحقول الكاملة ما بنزرعش صف
  // ناقص: الحساب بيتنشأ والملف بيتنشأ في التأهيل بعد تأكيد
  // البريد (نفس مسار Google القائم في /api/student/profile).
  if (profileComplete) {
    const { error: profileError } = await admin.from("student_profiles").insert({
      user_id: created.user.id,
      full_name: d.full_name,
      age: d.age,
      study_language: d.study_language,
      subject_id: d.subject_id ?? null,
      whatsapp,
      country: d.country,
      system_id: d.system_id ?? null,
      stage_id: d.stage_id ?? null,
      grade_id: d.grade_id ?? null,
      track_id: d.track_id ?? null,
      // الأنواع المولّدة لسه بتطلب subject_id نصًا؛ العمود يقبل الفراغ.
    } as never);

    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return fail("مقدرناش نحفظ بيانات الطالب. جرّب تاني.", 500);
    }
  }

  await recordAttribution({
    studentUserId: created.user.id,
    promoCode: d.referral_code || null,
    source: d.acquisition_source || null,
    utmCampaign: d.utm_campaign || null,
  });

  if (!needsVerification) {
    return Response.json({ ok: true }, { status: 201 });
  }

  const code = generateCode();
  try {
    await sendCodeMail(d.email, code, d.full_name);
  } catch (err) {
    // الكود ما وصلش: بنمسح الحساب عشان مايفضلش حساب معلّق صاحبه مش
    // قادر يدخل ومفيش كود بيوصله، ويقدر يسجل تاني بنفس البريد.
    await admin.auth.admin.deleteUser(created.user.id);
    if (isMailQuotaExhausted(err)) {
      return Response.json(
        { error: MAIL_QUOTA_MESSAGE, code: "MAIL_QUOTA_EXHAUSTED" },
        { status: 503 }
      );
    }
    return fail("مقدرناش نبعت كود التأكيد على البريد ده. جرّب تاني بعد شوية.", 502);
  }

  const state = freshState(code, created.user.id);
  const { error: stateError } = await admin.auth.admin.updateUserById(created.user.id, {
    app_metadata: { ...(created.user.app_metadata ?? {}), verify: state },
  });
  if (stateError) {
    // الحساب موجود والكود اتبعت بس حالته ما اتحفظتش فمش هيتقبل:
    // نقوله يدخل من صفحة الدخول ويطلب كود جديد بدل كود ميت.
    return fail(
      "حسابك اتعمل، بس مقدرناش نحفظ كود التأكيد. ادخل من صفحة الدخول بنفس الإيميل وكلمة السر واطلب كود جديد.",
      502
    );
  }

  return Response.json(
    {
      ok: true,
      needs_verification: true,
      email: d.email,
      verify_token: signVerifyToken(created.user.id),
    },
    { status: 201 }
  );
    }
