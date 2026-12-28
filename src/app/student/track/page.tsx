import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/student-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { signupOptions } from "@/lib/signup-options";
import { WHATSAPP_NUMBER } from "@/lib/wa-link";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import { secondLanguageLabel } from "@/lib/second-language-core";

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
      .select("system_id, stage_id, grade_id, track_id, second_language")
      .eq("user_id", student.userId)
      .maybeSingle<{
        system_id: string | null;
        stage_id: string | null;
        grade_id: string | null;
        track_id: string | null;
        second_language: string | null;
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
  if (!complete || !profile?.second_language) redirect("/student/onboarding");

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
    ["اللغة الثانية", secondLanguageLabel(profile?.second_language) ?? "—"],
    ["الترم", TERM_LABELS[term] ?? TERM_LABELS.full_year!],
  ];

  return (
    <PageShell width="focus">
      <StudentSections variant="bar" />
      <PageHeader demoIcon="lock"
          title="صفك وشعبتك"
          description="دي البيانات اللي أكّدتها في التأهيل، وموادك في نظملي مبنية عليها."
          className="mt-5"
        />
      <section className="card" aria-label="بيانات صفك">
        <div className="summary">
          {rows.map(([label, value]) => (
            <div className="row" key={label}>
              <span className="muted">{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
        <p className="warn-strip profile-warn" role="note" style={{ marginTop: "1rem" }}>
          <DemoIcon name="lock" /> <b>بيانات الصف مقفولة:</b> بيانات الصف والنظام والشعبة واللغة الثانية والترم
          مش بتتغيّر من حسابك بعد التأكيد، عشان موادك واختباراتك تفضل مظبوطة. لو فيها غلطة،
          تواصل مع دعم نظملي وهنراجعها معاك.
        </p>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.2rem" }}>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`السلام عليكم، أنا ${student.fullName} طالب في نظملي، وعندي غلطة في بيانات صفي المسجلة وعايز أراجعها مع الدعم.`)}`}
            target="_blank"
            rel="noreferrer"
            className="btn sm"
            style={{ textDecoration: "none" }}
          >
            تواصل مع الدعم على واتساب
          </a>
          <Link href="/student/profile" className="ghost-btn" style={{ textDecoration: "none" }}>
            ملفي الدراسي
          </Link>
        </div>
      </section>
    </PageShell>
  );
}
