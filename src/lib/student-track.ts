import { createAdminClient } from "@/lib/supabase/server";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";

/**
 * مسار الطالب (شعبة): علمي علوم، علمي رياضة، أدبي، أزهر.
 *
 * القاعدة اللي الملف ده بيخدمها: الطالب بيشوف مواده هو بس، والعدد اللي بيتعرض
 * جنب المادة هو عدد الأسئلة اللي فعلاً بتطبع من البنك، مش عدد صفوف خام.
 * عشان الرقم ما يوعدش بحاجة مش موجودة، العدّاد هنا بيستخدم نفس شرط مسار الورقة:
 *   answer_status في (official, derived, published_third_party)
 *   و needs_figure مش true
 *   و (model_answer موجود أو السؤال بأجزاء)
 * أي تغيير في الشرط ده لازم يتعمل هنا وفي مسار الورقة في نفس اللحظة.
 */

export const PRINTABLE_ANSWER_STATUSES = ["official", "derived", "published_third_party"] as const;

export interface TrackSubject {
  id: string;
  name: string;
  printable: number;
  /** أسئلة في البنك بس لسه مش جاهزة للطبع (رموز، اختيارات، شكل). */
  waiting: number;
  /** الجزء اللي مستني رموز علمية تتكتب، وهو أكبر سبب عادةً. */
  waitingSymbols: number;
}

export interface SubjectCount {
  printable: number;
  waiting: number;
  waitingSymbols: number;
}

export interface StudentTrackContext {
  trackId: string | null;
  trackName: string | null;
  gradeId: string | null;
  subjects: TrackSubject[];
}

interface ProfileRow {
  track_id: string | null;
  grade_id: string | null;
}

async function profileOf(userId: string): Promise<ProfileRow> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("student_profiles")
    .select("track_id, grade_id")
    .eq("user_id", userId)
    .maybeSingle<ProfileRow>();
  return { track_id: data?.track_id ?? null, grade_id: data?.grade_id ?? null };
}

/**
 * عدد الأسئلة القابلة للطبع لكل مادة، بنفس حكم الورقة بالظبط.
 *
 * قبل كده كان العدّاد بيعدّ الصفوف اللي عدّت شرط قاعدة البيانات بس، والورقة
 * بعد كده بترفض جزء منها (اختيار فيه رموز علمية من غير LaTeX، أو أقل من
 * أربع اختيارات، أو سؤال بيشاور على شكل مش مقصوص). يعني الطالب كان بيشوف رقم
 * أكبر من اللي ممكن يوصله، والكويز بياخد من نفس البركة الواسعة. دلوقتي العدّاد
 * والكويز والورقة بيستخدموا نفس الدالة، والفرق بيتقال بالنص: كام سؤال مستني.
 */
export async function printableCountsBySubject(): Promise<Map<string, SubjectCount>> {
  const admin = createAdminClient();
  const counts = new Map<string, SubjectCount>();
  const bump = (subject: string, key: keyof SubjectCount) => {
    const current = counts.get(subject) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
    current[key] += 1;
    counts.set(subject, current);
  };
  const pageSize = 1000;
  const columns =
    "subject, format, question, options, options_latex, figures, has_figure, answer_status, needs_figure, model_answer, parts";
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await admin
      .from("question_bank")
      .select(columns)
      .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
      .or("needs_figure.is.null,needs_figure.eq.false")
      .or("model_answer.not.is.null,parts.not.is.null")
      // نفس شروط الورقة بالحرف: الشكل المشكوك فيه، والسؤال بمفتاح مزدوج،
      // والسؤال مش العربي كله بره الحساب. من غير التلاتة دول العدّاد بيطلع
      // أعلى من رقم شاشة المدرس بـ47 سؤال، والطالب بيفتكر إن عنده أكتر.
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      .or("language.is.null,language.eq.ar")
      .range(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    for (const row of data as unknown as (BankQuestion & { subject: string | null })[]) {
      if (!row.subject) continue;
      const verdict = isPrintable(row, false);
      if (verdict.ok) {
        bump(row.subject, "printable");
        continue;
      }
      bump(row.subject, "waiting");
      if ((verdict.reason ?? "").startsWith("الاختيار رقم")) bump(row.subject, "waitingSymbols");
    }
    if (data.length < pageSize) break;
  }
  return counts;
}

/** مواد المسار مع العدد القابل للطبع لكل واحدة. */
export async function subjectsForTrack(trackId: string | null): Promise<TrackSubject[]> {
  const admin = createAdminClient();
  const counts = await printableCountsBySubject();
  if (!trackId) return [];

  const { data: links } = await admin
    .from("subject_grades")
    .select("subject_id")
    .eq("track_id", trackId);
  const allowed = new Set((links ?? []).map((row) => (row as { subject_id: string }).subject_id));
  if (allowed.size === 0) return [];

  const { data: subjects } = await admin
    .from("subjects")
    .select("id, name, language")
    .eq("is_active", true)
    .eq("language", "ar")
    .order("sort_order", { ascending: true });

  return ((subjects ?? []) as { id: string; name: string }[])
    .filter((subject) => allowed.has(subject.id))
    .map((subject) => {
      const count = counts.get(subject.name) ?? { printable: 0, waiting: 0, waitingSymbols: 0 };
      return {
        id: subject.id,
        name: subject.name,
        printable: count.printable,
        waiting: count.waiting,
        waitingSymbols: count.waitingSymbols,
      };
    })
    // مادة بعدد صفر بتفضل ظاهرة «قريبًا» بدل ما تختفي: رياضيات هي المادة اللي
    // بتعرّف علمي رياضة، وإخفاؤها بيخلي الطالب يفتكر شعبته ناقصة. العدد بيقول
    // الحقيقة، والحالة بتقول إنها جاية.
    ;
}

/** مسار الطالب الحالي، أو null لو لسه مختارش. */
export async function studentTrackFor(userId: string): Promise<StudentTrackContext> {
  const profile = await profileOf(userId);
  if (!profile.track_id) {
    return { trackId: null, trackName: null, gradeId: profile.grade_id, subjects: [] };
  }
  const admin = createAdminClient();
  const { data: track } = await admin
    .from("education_tracks")
    .select("name")
    .eq("id", profile.track_id)
    .maybeSingle<{ name: string }>();
  return {
    trackId: profile.track_id,
    trackName: track?.name ?? null,
    gradeId: profile.grade_id,
    subjects: await subjectsForTrack(profile.track_id),
  };
}

/** هل المادة دي من مواد مسار الطالب؟ الحارس اللي بيمنع الطلب المباشر. */
export async function subjectAllowedForStudent(
  userId: string,
  subjectName: string
): Promise<{ allowed: boolean; trackId: string | null; subjectId: string | null }> {
  const profile = await profileOf(userId);
  if (!profile.track_id) return { allowed: false, trackId: null, subjectId: null };
  const admin = createAdminClient();
  const { data: subject } = await admin
    .from("subjects")
    .select("id, name")
    .eq("name", subjectName)
    .eq("is_active", true)
    .maybeSingle<{ id: string; name: string }>();
  if (!subject) return { allowed: false, trackId: profile.track_id, subjectId: null };
  const { data: link } = await admin
    .from("subject_grades")
    .select("subject_id")
    .eq("track_id", profile.track_id)
    .eq("subject_id", subject.id)
    .maybeSingle<{ subject_id: string }>();
  return { allowed: Boolean(link), trackId: profile.track_id, subjectId: subject.id };
}
