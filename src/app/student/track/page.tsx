import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { requireStudent } from "@/lib/student-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { signupOptions } from "@/lib/signup-options";
import { WHATSAPP_NUMBER } from "@/lib/wa-link";
import StudentSections from "@/components/student/StudentSections";

export const dynamic = "force-dynamic";

const TERM_LABELS: Record<string, string> = {
  term1: "الفصل الدراسي الأول",
  term2: "الفصل الدراسي الثاني",
  full_year: "العام كاملًا",
};

/**
 * صفك وشعبتك — عرض فقط بعد التأهيل.
 *
 * البيانات اتأكدت بإقرار الطالب في التأهيل، فمفيش أي تعديل من هنا:
 * لا أزرار اختيار ولا مسار حفظ. الفرض خادمي في `/api/student/track`
 * و`/api/student/profile` وتريجر هجرة 058؛ الصفحة دي بتعرض المسجل
 * ورسالة التواصل مع الدعم بس. ملف ناقص بيروح يكمل تأهيله الأول.
 */
export default async function TrackPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const [{ data: profile }, options] = await Promise.all([
    admin
      .from("student_profiles")
      .select("system_id, stage_id, grade_id, track_id")
      .eq("user_id", student.userId)
      .maybeSingle<{
        system_id: string | null;
        stage_id: string | null;
        grade_id: string | null;
        track_id: string | null;
      }>(),
    signupOptions().catch(() => null),
  ]);

  const grade = profile?.grade_id
    ? options?.grades.find((row) => row.id === profile.grade_id) ?? null
    : null;
  const gradeHasTracks = Boolean(
    grade &&
      (grade.has_tracks || options?.tracks.some((row) => row.grade_id === grade.id))
  );
  const complete = Boolean(grade && (!gradeHasTracks || profile?.track_id));
  if (!complete) redirect("/student/onboarding");

  const stage = options?.stages.find((row) => row.id === grade!.stage_id) ?? null;
  const system =
    options?.systems.find(
      (row) => row.id === (profile?.system_id ?? stage?.system_id)
    ) ?? null;
  const track = profile?.track_id
    ? options?.tracks.find((row) => row.id === profile.track_id) ?? null
    : null;

  let term = "full_year";
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const raw = (user?.user_metadata as Record<string, unknown> | undefined)
      ?.current_term;
    if (raw === "term1" || raw === "term2" || raw === "full_year") term = raw;
  } catch {
    // الترم بيظهر بالعام كاملًا لو قراءة الحساب اتعطلت.
  }

  const rows: [string, string][] = [
    ["النظام التعليمي", system?.name ?? "—"],
    ["المرحلة", stage?.name ?? "—"],
    ["الصف", grade!.name],
    ...(gradeHasTracks ? [["الشعبة", track?.name ?? "—"] as [string, string]] : []),
    ["الترم", TERM_LABELS[term] ?? TERM_LABELS.full_year!],
  ];

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-6 sm:px-6">
      <StudentSections variant="bar" />
      <header className="mt-5">
        <h1 className="text-2xl font-extrabold text-ink">صفك وشعبتك</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          دي البيانات اللي أكّدتها في التأهيل، وموادك في نظملي مبنية عليها.
        </p>
      </header>

      <dl className="card mt-5 divide-y divide-line overflow-hidden">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
            <dd className="text-sm font-extrabold text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="alert-info mt-4 items-start">
        <Lock size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
        <p className="text-sm leading-7">
          بيانات الصف والنظام والشعبة والترم مش بتتغيّر من حسابك بعد التأكيد، عشان
          موادك واختباراتك تفضل مظبوطة. لو فيها غلطة، تواصل مع دعم نظملي وهنراجعها
          معاك.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`السلام عليكم، أنا ${student.fullName} طالب في نظملي، وعندي غلطة في بيانات صفي المسجلة وعايز أراجعها مع الدعم.`)}`}
          target="_blank"
          rel="noreferrer"
          className="btn-primary min-h-11 px-5"
        >
          تواصل مع الدعم على واتساب
        </a>
        <Link href="/student/profile" className="btn-secondary min-h-11 px-5">
          ملفي الدراسي
        </Link>
      </div>
    </main>
  );
}
