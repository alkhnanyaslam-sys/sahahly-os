import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import MyTeachers from "@/components/student/MyTeachers";
import { membershipsForStudent, groupMemberships } from "@/lib/student-teachers";

export const metadata: Metadata = { title: "واجبات وكويزات مدرسيني" };
export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, string> = {
  homework: "واجب إلكتروني",
  quiz: "كويز إلكتروني",
  mock_exam: "امتحان إلكتروني",
};

/** كل مدرس لوحده: مادته ومجموعته وكود الطالب وتقييماته الإلكترونية. */
export default async function StudentHomeworkPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const memberships = await membershipsForStudent(student.userId).catch(() => []);
  const active = memberships.filter((row) => row.isActive && row.groupId);
  const groupIds = [...new Set(active.map((row) => row.groupId as string))];

  let rows: any[] = [];
  if (groupIds.length) {
    const { data } = await (admin as any).from("assessments")
      .select("id, title, type, group_id, teacher_id, deadline, duration_minutes, expected_question_count, published_at")
      .in("group_id", groupIds).is("archived_at", null).not("published_at", "is", null)
      .order("created_at", { ascending: false }).limit(200)
      .abortSignal(AbortSignal.timeout(8000));
    rows = data ?? [];
  }
  const ids = rows.map((row) => row.id);
  const counts = new Map<string, number>();
  const attempts = new Map<string, any>();
  if (ids.length) {
    const [{ data: questions }, { data: attemptRows }] = await Promise.all([
      admin.from("assessment_questions").select("assessment_id").in("assessment_id", ids),
      admin.from("assessment_attempts").select("assessment_id, score, max_score, status")
        .eq("student_id", student.userId).in("assessment_id", ids),
    ]);
    for (const row of questions ?? []) counts.set(row.assessment_id as string, (counts.get(row.assessment_id as string) ?? 0) + 1);
    for (const row of attemptRows ?? []) attempts.set(row.assessment_id as string, row);
  }
  const visible = rows.filter((row) => (counts.get(row.id) ?? 0) > 0);
  const teachers = groupMemberships(active);

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="clipboard" title="واجبات وكويزات مدرسيني"
        description="كل مدرس لوحده بمادته ومجموعته وكودك عنده. التسليم كويز إلكتروني جوه حسابك، من غير بوابة ومن غير صورة." className="mt-5" />
      <MyTeachers memberships={memberships} />
      {visible.length ? (
        <div className="grid" style={{ gap: "1.2rem", marginTop: "1.2rem" }}>
          {teachers.map((teacher) => {
            const teacherRows = visible.filter((row) => row.teacher_id === teacher.teacherId);
            if (!teacherRows.length) return null;
            return (
              <section key={teacher.teacherId} aria-label={`${teacher.teacherName} ${teacher.subject}`}>
                <div className="sec-title"><div>
                  <h2>{teacher.teacherName} — {teacher.subject}</h2>
                  <p className="small muted">{teacher.rows.map((row) => `${row.groupName}: كودك ${row.studentCode}`).join(" • ")}</p>
                </div></div>
                <div className="grid" style={{ gap: ".9rem" }}>
                  {teacherRows.map((item) => {
                    const membership = active.find((row) => row.groupId === item.group_id);
                    const attempt = attempts.get(item.id);
                    const done = attempt && attempt.status !== "in_progress";
                    const started = attempt?.status === "in_progress";
                    return (
                      <article className="card" key={item.id}>
                        <div style={{ display: "flex", gap: ".6rem", alignItems: "center", flexWrap: "wrap" }}>
                          <span className="pill">{TYPE_LABELS[item.type] ?? "تقييم إلكتروني"}</span>
                          <b>{item.title}</b>
                          <span className={`pill ${done ? "green" : "amber"}`} style={{ marginInlineStart: "auto" }}>
                            {done ? (attempt.status === "approved" ? "تم التسليم — معتمد" : "تم التسليم")
                              : started ? "بدأته ولسه ما سلّمتش"
                              : item.deadline ? `الموعد: ${formatDateTimeAr(item.deadline)}` : "لسه ما حلّيتوش"}
                          </span>
                        </div>
                        <p className="card-sub" style={{ margin: ".5rem 0 .8rem" }}>
                          {membership?.groupName} • كودك: <b dir="ltr">{membership?.studentCode}</b> •{" "}
                          <span className="num">{toArabicDigits(counts.get(item.id) ?? item.expected_question_count ?? 0)}</span> سؤال
                          {item.duration_minutes ? ` • مدة الحل ${toArabicDigits(item.duration_minutes)} دقيقة` : ""}
                          {done ? attempt.status === "approved" ? ` • درجتك المعتمدة ${toArabicDigits(Number(attempt.score))} / ${toArabicDigits(Number(attempt.max_score))} — محفوظة في درجاتك عند مدرسك` : " • مستنية اعتماد مدرسك" : ""}
                        </p>
                        <Link href={`/student/assessments/${item.id}`} className="btn sm" style={{ textDecoration: "none" }}>
                          <DemoIcon name="play" /> {done ? "شوف تسليمك" : started ? "كمّل الكويز" : "ابدأ الكويز الإلكتروني"}
                        </Link>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState demoIcon="clipboard" title="مفيش واجبات أو كويزات دلوقتي"
          description={active.length
            ? "أول ما أي مدرس يرفع واجب أو كويز أو امتحان لمجموعتك، هيظهر إشعار على شاشتك وهيتظّم هنا تحت اسم المدرس والمادة والمجموعة."
            : "حسابك مش مربوط بمجموعة عند مدرس لسه. افتح لينك مجموعة مدرسك وسجّل بياناتك، وبعد موافقته هتظهر هنا."}
          action={<Link href="/student/join-teacher" className="btn" style={{ textDecoration: "none" }}>الانضمام لمدرس</Link>} />
      )}
    </PageShell>
  );
}
