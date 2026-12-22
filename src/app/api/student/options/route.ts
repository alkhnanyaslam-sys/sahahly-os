import { createAdminClient } from "@/lib/supabase/server";
import { getStudentContext } from "@/lib/student-auth";
import { studentTrackFor } from "@/lib/student-track";

export const runtime = "nodejs";
export const revalidate = 300;

const LANGUAGES = ["ar", "en", "fr", "de"] as const;

async function currentProfileSubject(): Promise<string | null> {
  try {
    const { getStudentContext } = await import("@/lib/student-auth");
    const context = await getStudentContext();
    return context?.subjectId ?? null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  // مسار الطالب: مواده هو بس، ومع كل مادة العدد اللي فعلاً بيتطبع من البنك.
  // الطالب اللي لسه مختارش مسار بيرجع track_id = null، والشاشة بتسأله سؤال واحد.
  let track: Awaited<ReturnType<typeof studentTrackFor>> | null = null;
  try {
    const context = await getStudentContext();
    if (context?.userId) track = await studentTrackFor(context.userId);
  } catch {
    track = null;
  }

  // مادة الطالب المحفوظة من التسجيل، ليبدأ النموذج عليها بدل أول مادة في القائمة.
  const profileSubjectId = await currentProfileSubject();
  const language = new URL(request.url).searchParams.get("language");
  const admin = createAdminClient();

  let subjectsQuery = admin
    .from("subjects")
    .select("id, name, language")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (language && (LANGUAGES as readonly string[]).includes(language)) {
    subjectsQuery = subjectsQuery.eq("language", language);
  }

  // مهلة ٨ ثوانٍ (إصلاح 504): رد 503 سريع أرحم من تعليق الطلب لحد مهلة المنصة.
  const queriesResult = await Promise.race([
    Promise.all([
    subjectsQuery,
    admin
      .from("education_systems")
      .select("id, country, name")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    admin
      .from("education_stages")
      .select("id, system_id, name")
      .order("sort_order", { ascending: true }),
    admin
      .from("education_grades")
      .select("id, stage_id, name, has_tracks")
      .order("sort_order", { ascending: true }),
    admin
      .from("education_tracks")
      .select("id, grade_id, name")
      .order("sort_order", { ascending: true }),
    // مواد كل صف وشعبة، من قرار الوزير 234 لسنة 2025 — عشان الطالب ما يشوفش
    // مادة مش من مواد صفه (طالب أدبي مش بيشوف الفيزياء).
    admin.from("subject_grades").select("subject_id, grade_id, track_id"),
    ]),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  if (!queriesResult) {
    return Response.json(
      { error: "الخادم مشغول دلوقتي. جرّب تاني بعد لحظات." },
      { status: 503 }
    );
  }
  const [subjects, systems, stages, grades, tracks, subjectGrades] = queriesResult;

  if (
    subjects.error ||
    systems.error ||
    stages.error ||
    grades.error ||
    tracks.error ||
    subjectGrades.error
  ) {
    return Response.json(
      { error: "مقدرناش نحمّل الخيارات. حدّث الصفحة وجرّب تاني." },
      { status: 500 }
    );
  }

  return Response.json({
    track_id: track?.trackId ?? null,
    track_name: track?.trackName ?? null,
    track_subjects: track?.subjects ?? [],
    profile_subject_id: profileSubjectId,
    subjects: subjects.data ?? [],
    systems: systems.data ?? [],
    stages: stages.data ?? [],
    grades: grades.data ?? [],
    tracks: tracks.data ?? [],
    subject_grades: subjectGrades.data ?? [],
  });
}
