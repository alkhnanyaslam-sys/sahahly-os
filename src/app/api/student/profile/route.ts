import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { firstZodError } from "@/lib/validation";
import { signupOptions } from "@/lib/signup-options";
import { normalizeEgyptPhone } from "@/lib/utils";
import { recordAttribution } from "@/lib/growth-server";
import { SECOND_LANGUAGE_CODES } from "@/lib/second-language-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ملف الطالب والتأهيل (onboarding) — الإنشاء والاستكمال مرة واحدة.
 *
 * - GET: حالة الملف (موجود؟ مكتمل؟ مقفول؟) وبريد الحساب المسجل،
 *   لصفحات التأهيل والملف وردّ دخول Google.
 * - POST: تأكيد التأهيل «ابدأ التعلم» بإقرار صريح. لو الملف مش موجود
 *   (دخول Google أول مرة) بيتنشأ؛ ولو موجود ناقص الصف بيستكمل؛ ولو
 *   مكتمل أصلًا بيرفض أي تغيير للصف/النظام/الشعبة/الترم (403) —
 *   القفل خادمي هنا وفي `/api/student/track`، وتريجر هجرة 058 بيقفله
 *   على مستوى قاعدة البيانات كمان. مفيش خطوة اختيار مواد: مواد الصف
 *   والشعبة بتفتح تلقائيًا من خريطة المنهج.
 */

const uuid = z.string().uuid();

const onboardingSchema = z.object({
  acknowledged: z.literal(true, {
    errorMap: () => ({ message: "لازم تقرّ إن بيانات صفك صحيحة قبل ما تبدأ." }),
  }),
  age: z.number().int().min(5).max(80).optional(),
  study_language: z.enum(["ar", "en", "fr", "de"]).optional(),
  whatsapp: z.string().trim().min(8).max(20).optional(),
  country: z.string().trim().min(2).max(60).optional(),
  full_name: z.string().trim().min(2).max(100).optional(),
  system_id: uuid.nullable().optional(),
  stage_id: uuid.nullable().optional(),
  grade_id: uuid,
  track_id: uuid.nullable().optional(),
  current_term: z.enum(["term1", "term2", "full_year"]).optional(),
  // اللغة الثانية شرط في التأهيل: الطالب بيحددها وهو بيسجل وبتتقفل
  // مع الصف/الشعبة بعد التأكيد (تغييرها للمالك فقط).
  second_language: z.enum(SECOND_LANGUAGE_CODES, {
    errorMap: () => ({ message: "اختار لغتك الثانية (فرنساوي/ألماني/إيطالي/إسباني/صيني)." }),
  }),
  referral_code: z.string().trim().max(24).optional(),
});

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, ...(code ? { code } : {}) }, { status });
}

async function sessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

interface ProfileRow {
  user_id: string;
  full_name: string;
  age: number;
  study_language: string;
  whatsapp: string;
  country: string;
  system_id: string | null;
  stage_id: string | null;
  grade_id: string | null;
  track_id: string | null;
  second_language: string | null;
}

const PROFILE_COLUMNS =
  "user_id, full_name, age, study_language, whatsapp, country, system_id, stage_id, grade_id, track_id, second_language";
const PROFILE_COLUMNS_LEGACY =
  "user_id, full_name, age, study_language, whatsapp, country, system_id, stage_id, grade_id, track_id";

/** قراءة الملف؛ قبل هجرة 060 عمود اللغة الثانية مش موجود فنقرا بدونه. */
async function readProfile(userId: string): Promise<ProfileRow | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_profiles")
    .select(PROFILE_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle<ProfileRow>();
  if (!error) return data;
  const fallback = await admin
    .from("student_profiles")
    .select(PROFILE_COLUMNS_LEGACY)
    .eq("user_id", userId)
    .maybeSingle<Omit<ProfileRow, "second_language">>();
  if (fallback.error) throw fallback.error;
  return fallback.data ? { ...fallback.data, second_language: null } : null;
}

export async function GET() {
  const user = await sessionUser();
  if (!user) return fail("لازم تسجّل دخول الأول.", 401);

  let profile: ProfileRow | null;
  try {
    profile = await readProfile(user.id);
  } catch {
    return fail("مقدرناش نقرا ملفك دلوقتي. جرّب تاني.", 500);
  }

  const options = await signupOptions().catch(() => null);
  const grade = profile?.grade_id
    ? options?.grades.find((row) => row.id === profile.grade_id) ?? null
    : null;
  const gradeHasTracks = Boolean(
    grade &&
      (grade.has_tracks ||
        options?.tracks.some((row) => row.grade_id === grade.id))
  );
  const complete = Boolean(grade && (!gradeHasTracks || profile?.track_id));
  const term =
    (user.user_metadata as Record<string, unknown> | undefined)?.current_term;

  return Response.json({
    email: user.email ?? null,
    email_confirmed: Boolean(user.email_confirmed_at),
    exists: Boolean(profile),
    complete,
    locked: complete,
    second_language: profile?.second_language ?? null,
    // طالب حالي مكتمل الصف وبلا لغة ثانية: يُطلب منه الاختيار عند
    // أول دخول من غير ما جلسته أو حسابه يتكسروا.
    needs_second_language: complete && !profile?.second_language,
    current_term:
      term === "term1" || term === "term2" || term === "full_year"
        ? term
        : "full_year",
    profile: profile
      ? {
          full_name: profile.full_name,
          age: profile.age,
          study_language: profile.study_language,
          whatsapp: profile.whatsapp,
          country: profile.country,
          system_id: profile.system_id,
          stage_id: profile.stage_id,
          grade_id: profile.grade_id,
          track_id: profile.track_id,
          second_language: profile.second_language,
        }
      : null,
  });
}

export async function POST(request: Request) {
  const user = await sessionUser();
  if (!user) return fail("لازم تسجّل دخول الأول.", 401);
  if (!user.email_confirmed_at) {
    return fail("أكّد بريدك بالكود الأول، وبعدين كمّل بياناتك.", 403, "email_unconfirmed");
  }

  const parsed = onboardingSchema.safeParse(
    await request.json().catch(() => ({}))
  );
  if (!parsed.success) {
    return fail(
      firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني."),
      400
    );
  }
  const d = parsed.data;

  const admin = createAdminClient();
  let existing: ProfileRow | null;
  try {
    existing = await readProfile(user.id);
  } catch {
    return fail("مقدرناش نقرا ملفك دلوقتي. جرّب تاني.", 500);
  }

  // تسلسل النظام > المرحلة > الصف > الشعبة من كاش الخيارات المرجعي.
  const options = await signupOptions();
  const grade = options.grades.find((row) => row.id === d.grade_id) ?? null;
  if (!grade) return fail("الصف المختار غير صحيح.", 400);
  const stage = options.stages.find((row) => row.id === grade.stage_id) ?? null;
  const systemId = d.system_id ?? stage?.system_id ?? null;
  if (stage && systemId && stage.system_id !== systemId) {
    return fail("النظام والمرحلة غير متطابقين.", 400);
  }
  if (d.stage_id && d.stage_id !== grade.stage_id) {
    return fail("الصف مش من المرحلة المختارة.", 400);
  }
  const gradeHasTracks =
    grade.has_tracks || options.tracks.some((row) => row.grade_id === grade.id);
  const track = d.track_id
    ? options.tracks.find(
        (row) => row.id === d.track_id && row.grade_id === grade.id
      ) ?? null
    : null;
  if (d.track_id && !track) return fail("الشعبة المختارة غير صحيحة.", 400);
  if (gradeHasTracks && !track) return fail("اختار الشعبة.", 400);

  // القفل: ملف مكتمل = بيانات الصف ثابتة من حساب الطالب نهائيًا.
  if (existing?.grade_id) {
    const existingGrade =
      options.grades.find((row) => row.id === existing.grade_id) ?? null;
    const existingHasTracks = Boolean(
      existingGrade &&
        (existingGrade.has_tracks ||
          options.tracks.some((row) => row.grade_id === existingGrade.id))
    );
    const alreadyComplete = Boolean(
      existingGrade && (!existingHasTracks || existing.track_id)
    );
    if (alreadyComplete) {
      const same =
        existing.grade_id === grade.id &&
        (existing.track_id ?? null) === (track?.id ?? null) &&
        (existing.system_id ?? systemId) === systemId;
      if (!same) {
        return fail(
          "بيانات صفك متسجلة ومش بتتغيّر من حسابك. لو فيها غلطة، تواصل مع دعم نظملي.",
          403,
          "onboarding_locked"
        );
      }
      // اللغة الثانية مقفولة زي الصف: مختلفة عن المسجلة = رفض.
      if (
        existing.second_language &&
        existing.second_language !== d.second_language
      ) {
        return fail(
          "لغتك الثانية متسجلة ومش بتتغيّر من حسابك. لو فيها غلطة، تواصل مع دعم نظملي.",
          403,
          "onboarding_locked"
        );
      }
      if (!existing.second_language) {
        const { error } = await admin
          .from("student_profiles")
          .update({ second_language: d.second_language } as never)
          .eq("user_id", user.id);
        if (error) return fail("مقدرناش نحفظ لغتك الثانية. جرّب تاني.", 500);
      }
      return Response.json({ ok: true, already_complete: true });
    }
  }

  const term = d.current_term ?? "full_year";
  const studyFields = {
    system_id: systemId,
    stage_id: grade.stage_id,
    grade_id: grade.id,
    track_id: track?.id ?? null,
    second_language: d.second_language,
  };

  if (existing) {
    const { error } = await admin
      .from("student_profiles")
      .update({
        ...studyFields,
        ...(d.age ? { age: d.age } : {}),
        ...(d.study_language ? { study_language: d.study_language } : {}),
      })
      .eq("user_id", user.id);
    if (error) return fail("مقدرناش نحفظ بياناتك. جرّب تاني.", 500);
  } else {
    // أول مرة (Google): الملف بيتنشأ من بيانات التأهيل، والاسم من الحساب.
    const fullName =
      d.full_name ??
      (typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : "");
    if (fullName.trim().length < 2) return fail("اكتب اسمك.", 400);
    if (!d.age) return fail("اكتب عمرك.", 400);
    if (!d.whatsapp) return fail("اكتب رقم الواتساب.", 400);
    const digits = d.whatsapp.replace(/[^\d]/g, "");
    const whatsapp = normalizeEgyptPhone(d.whatsapp) ?? digits;
    if (whatsapp.length < 8 || whatsapp.length > 15) {
      return fail("رقم الواتساب مش مظبوط.", 400);
    }
    const { error } = await admin.from("student_profiles").insert({
      // الأنواع المولّدة لسه بتطلب subject_id؛ العمود نفسه يقبل الفراغ.
      user_id: user.id,
      full_name: fullName.trim(),
      age: d.age,
      study_language: d.study_language ?? "ar",
      // بلا مادة مختارة: مواد الصف كلها بتفتح تلقائيًا بعد التأهيل.
      whatsapp,
      country: d.country ?? "مصر",
      ...studyFields,
    } as never);
    if (error) return fail("مقدرناش نعمل ملفك. جرّب تاني.", 500);
    if (d.referral_code) {
      await recordAttribution({
        studentUserId: user.id,
        promoCode: d.referral_code,
        source: null,
        utmCampaign: null,
      }).catch(() => undefined);
    }
  }

  // الترم في بيانات الحساب (المصدر الحالي)، وبأفضل جهد في عمود الملف
  // بعد هجرة 055، وختم القفل/الإقرار بعد هجرة 058 — فشل أيٍّ منهما
  // قبل تطبيق هجرته ما يوقفش التأهيل، والقفل الخادمي شغال من هنا.
  await admin.auth.admin
    .updateUserById(user.id, {
      user_metadata: { ...(user.user_metadata ?? {}), current_term: term, role: "student" },
    })
    .catch(() => undefined);
  await admin
    .from("student_profiles")
    .update({ current_term: term } as never)
    .eq("user_id", user.id)
    .then(
      () => undefined,
      () => undefined
    );
  const now = new Date().toISOString();
  await admin
    .from("student_profiles")
    .update({ onboarding_acknowledged_at: now, onboarding_locked_at: now } as never)
    .eq("user_id", user.id)
    .then(
      () => undefined,
      () => undefined
    );

  return Response.json({ ok: true, complete: true, locked: true });
}
