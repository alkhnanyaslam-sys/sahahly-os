import { getStudentContext } from "@/lib/student-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { studentTrackFor } from "@/lib/student-track";
import { personalizationFor } from "@/lib/student-personalization";
import { signupOptions } from "@/lib/signup-options";
import { withTimeout } from "@/lib/perf-cache";

export const runtime = "nodejs";

/**
 * خيارات تسجيل/كويز الطالب.
 *
 * قبل الإصلاح (٢٢ ديسمبر ٢٠٢٦) كل طلب — حتى زائر صفحة التسجيل اللي لسه
 * معندوش حساب — كان بيعمل فحص جلسة و٦ استعلامات حية، والطالب المسجّل
 * كان بيشدّ عدّادات بنك بمسح كامل. مع إشباع قاعدة البيانات الرد بقى
 * 503 بعد ~٨ ثواني في كل مرة، وصفحة التسجيل وقفت على «مقدرناش نحمّل
 * الخيارات».
 *
 * دلوقتي مسارين منفصلين:
 * - مجهول (مفيش كوكي جلسة): خيارات مرجعية من Data Cache بساعة +
 *   Cache-Control عام، من غير جلسة ولا عدّادات ولا قاعدة بيانات في
 *   الطلب العادي.
 * - مسجّل: نفس الخيارات + مساره ومواده بعدّاداتها (كاش ٣٠ دقيقة)،
 *   بمهلة ٦ ثوانٍ وfallback فاضي للجزء الشخصي بس — الخيارات نفسها
 *   مابتقعش لو العدّاد اتأخر.
 */

const LANGUAGES = ["ar", "en", "fr", "de"] as const;

const PUBLIC_HEADERS = {
  // CDN بيخدم النسخة ساعة، وبعدها stale أثناء التحديث الخلفي ليوم:
  // التسجيل مايستناش قاعدة بيانات مشغولة أبدًا بعد أول تحميل ناجح.
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

function hasAuthCookie(request: Request): boolean {
  const cookie = request.headers.get("cookie") ?? "";
  return /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(cookie);
}

export async function GET(request: Request) {
  const language = new URL(request.url).searchParams.get("language");

  let options;
  try {
    options = await withTimeout(signupOptions(), 6000, null);
  } catch {
    options = null;
  }
  if (!options) {
    return Response.json(
      { error: "الخادم مشغول دلوقتي. جرّب تاني بعد لحظات." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const subjects =
    language && (LANGUAGES as readonly string[]).includes(language)
      ? options.subjects.filter((subject) => subject.language === language)
      : options.subjects;

  const base = {
    subjects,
    systems: options.systems,
    stages: options.stages,
    grades: options.grades,
    tracks: options.tracks,
    subject_grades: options.subject_grades,
  };

  if (!hasAuthCookie(request)) {
    // الكاش العام على CDN لطلب التسجيل الصريح بس (?public=1): نفس الرابط
    // بيخدم الطالب المسجّل ببيانات شخصية، وكاش CDN على الرابط وحده كان
    // هيقدّم نسخة الزائر للطالب فيختفي مساره ومواده.
    const publicRequest =
      new URL(request.url).searchParams.get("public") === "1";
    return Response.json(
      {
        track_id: null,
        track_name: null,
        system_id: null,
        stage_id: null,
        current_term: "full_year",
        track_subjects: [],
        profile_subject_id: null,
        ...base,
      },
      { headers: publicRequest ? PUBLIC_HEADERS : PRIVATE_HEADERS }
    );
  }

  // الجزء الشخصي بمهلة: بطء الجلسة/العدّاد مايقفلش الخيارات.
  const personal = await withTimeout(
    (async () => {
      const context = await getStudentContext();
      if (!context?.userId) {
        return {
          track_id: null,
          track_name: null,
          grade_id: null,
          system_id: null,
          stage_id: null,
          current_term: "full_year",
          profile_complete: false,
          track_subjects: [] as Awaited<ReturnType<typeof studentTrackFor>>["subjects"],
          profile_subject_id: null,
        };
      }
      const admin = createAdminClient();
      const supabase = await createClient();
      const [track, personalization, profileResult, userResult] =
        await Promise.all([
          studentTrackFor(context.userId, context.email),
          personalizationFor(context.userId),
          admin
            .from("student_profiles")
            .select("system_id, stage_id")
            .eq("user_id", context.userId)
            .maybeSingle<{
              system_id: string | null;
              stage_id: string | null;
            }>(),
          supabase.auth.getUser(),
        ]);
      const term = (
        userResult.data.user?.user_metadata as
          | Record<string, unknown>
          | undefined
      )?.current_term;
      return {
        track_id: track.trackId,
        track_name: track.trackName,
        grade_id: personalization.gradeId,
        system_id: profileResult.data?.system_id ?? null,
        stage_id: profileResult.data?.stage_id ?? null,
        current_term:
          term === "term1" || term === "term2" || term === "full_year"
            ? term
            : "full_year",
        profile_complete: personalization.complete,
        track_subjects: track.subjects,
        profile_subject_id: context.subjectId ?? null,
      };
    })(),
    6000,
    {
      track_id: null,
      track_name: null,
      grade_id: null,
      system_id: null,
      stage_id: null,
      current_term: "full_year",
      profile_complete: false,
      track_subjects: [] as Awaited<ReturnType<typeof studentTrackFor>>["subjects"],
      profile_subject_id: null,
    }
  );

  return Response.json({ ...personal, ...base }, { headers: PRIVATE_HEADERS });
}
