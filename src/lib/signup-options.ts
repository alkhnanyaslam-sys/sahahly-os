import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { withTimeout } from "@/lib/perf-cache";
import fallbackSnapshot from "@/lib/signup-options-fallback.json";

/**
 * خيارات التسجيل الثابتة (مواد/أنظمة/مراحل/صفوف/شعب/روابط المواد بالصفوف).
 *
 * دي بيانات مرجعية بتتغير نادرًا، وكانت بتتقرا بـ٦ استعلامات حية في كل
 * طلب لصفحة تسجيل الطالب — مربوطة كمان بفحص جلسة وعدّادات بنك، فأي
 * إشباع في قاعدة البيانات كان بيقفل التسجيل كله («مقدرناش نحمّل
 * الخيارات» بعد ٨ ثواني). دلوقتي:
 * - Data Cache مشترك بين كل الـinstances لمدة 10 دقائق (stale بيتخدم أثناء
 *   التحديث)، فالطلب العادي مايلمسش قاعدة البيانات أصلًا.
 * - كل استعلام بمهلة إلغاء ٥ ثوانٍ.
 * - الفشل بيرمي ومابيتخزنش، فالمحاولة اللي بعدها بتعيد القراءة.
 */

export interface SignupOptions {
  subjects: { id: string; name: string; language: string }[];
  systems: { id: string; country: string; name: string }[];
  stages: { id: string; system_id: string; name: string }[];
  grades: { id: string; stage_id: string; name: string; has_tracks: boolean }[];
  tracks: { id: string; grade_id: string; name: string }[];
  subject_grades: { subject_id: string; grade_id: string; track_id: string | null }[];
}

async function loadSignupOptions(): Promise<SignupOptions> {
  const admin = createAdminClient();
  const signal = () => AbortSignal.timeout(5000);
  const [subjects, systems, stages, grades, tracks, subjectGrades] =
    await Promise.all([
      admin
        .from("subjects")
        .select("id, name, language")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .abortSignal(signal()),
      admin
        .from("education_systems")
        .select("id, country, name")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .abortSignal(signal()),
      admin
        .from("education_stages")
        .select("id, system_id, name")
        .order("sort_order", { ascending: true })
        .abortSignal(signal()),
      admin
        .from("education_grades")
        .select("id, stage_id, name, has_tracks")
        .order("sort_order", { ascending: true })
        .abortSignal(signal()),
      admin
        .from("education_tracks")
        .select("id, grade_id, name")
        .order("sort_order", { ascending: true })
        .abortSignal(signal()),
      // مواد كل صف وشعبة، من قرار الوزير 234 لسنة 2025 — عشان الطالب ما يشوفش
      // مادة مش من مواد صفه (طالب أدبي مش بيشوف الفيزياء).
      admin
        .from("subject_grades")
        .select("subject_id, grade_id, track_id")
        .abortSignal(signal()),
    ]);

  const failed = [subjects, systems, stages, grades, tracks, subjectGrades].find(
    (result) => result.error || !result.data
  );
  if (failed) {
    throw new Error("signup options load failed", { cause: failed.error ?? undefined });
  }

  return {
    subjects: (subjects.data ?? []) as SignupOptions["subjects"],
    systems: (systems.data ?? []) as SignupOptions["systems"],
    stages: (stages.data ?? []) as SignupOptions["stages"],
    grades: (grades.data ?? []) as SignupOptions["grades"],
    tracks: (tracks.data ?? []) as SignupOptions["tracks"],
    subject_grades: (subjectGrades.data ?? []) as SignupOptions["subject_grades"],
  };
}

// v2 (هجرة 071، قبول أولى/تانية 28 ديسمبر 2026): خريطة مواد
// البكالوريا دخلت subject_grades، وكاش v1 بساعة كاملة خلى طالب
// البكالوريا يشوف صفر مواد والكويز يرجع 400 رغم إن الخريطة مزروعة
// حيًا — مفيش أي مسار كان بيبطل التاج بعد زرع بالهجرة. المفتاح
// الجديد بيقرا الخريطة فور النشر، والعمر 10 دقائق بس عشان أي زرع
// مرجعي جاي ما يختفيش ساعة، وكرون العدّادات اليومي بيبطل التاج كمان.
const cachedSignupOptions = unstable_cache(loadSignupOptions, ["signup-options-v2"], {
  revalidate: 600,
  tags: ["signup-options"],
});

// نسخة مرجعية مضمّنة (لقطة 28 ديسمبر 2026 بعد هجرة 071 — شاملة
// البكالوريا و171 رابط مادة؛ لقطة 22 ديسمبر كانت قبل البكالوريا
// أصلًا فأي timeout كان بيصفّر مواد طالبها): لو قاعدة البيانات واقعة
// والكاش بارد، التسجيل بيكمل بالخيارات دي بدل 503 — البيانات المرجعية
// بتتغير نادرًا، وأي تغيير لاحق بيبان أول ما القراءة الحية تنجح.
// فشل القراءة بيتمنع تكراره ٦٠ ثانية عشان الطلبات ماتخنقش قاعدة واقعة.
const FALLBACK = fallbackSnapshot as SignupOptions;
let lastLoadFailureAt = 0;

export async function signupOptions(): Promise<SignupOptions> {
  if (Date.now() - lastLoadFailureAt < 60_000) return FALLBACK;
  try {
    const loaded = await withTimeout(cachedSignupOptions(), 5000, null);
    if (loaded) return loaded;
    lastLoadFailureAt = Date.now();
    return FALLBACK;
  } catch {
    lastLoadFailureAt = Date.now();
    return FALLBACK;
  }
}
