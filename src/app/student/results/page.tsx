import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, subjectLabel, toArabicDigits } from "@/lib/utils";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";
import { groupMemberships, membershipsForStudent } from "@/lib/student-teachers";

export const metadata: Metadata = { title: "درجاتك عند كل مدرس" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  submitted: "اتسلّم", in_progress: "بتحل", ready: "جاهز",
  generating: "بيتجهز", expired: "الوقت خلص", failed: "ما نفعش",
};

/** سجل النتائج: كل جلسات الكويز الحقيقية، الأحدث أولًا. */
export default async function StudentResultsPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const { data } = await admin
    .from("quiz_sessions")
    .select("id, subject, topic, status, score, num_questions, created_at")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(100)
    .abortSignal(AbortSignal.timeout(5000));
  const list = data ?? [];
  const memberships = await membershipsForStudent(student.userId).catch(() => []);
  const teachers = groupMemberships(memberships);
  const groupIds = [...new Set(memberships.map((m) => m.groupId).filter(Boolean))] as string[];
  let teacherAssessments: any[] = [];
  if (groupIds.length) {
    const { data: rows } = await (admin as any).from("assessments")
      .select("id, title, type, teacher_id, group_id")
      .in("group_id", groupIds).not("published_at", "is", null).limit(500);
    teacherAssessments = rows ?? [];
  }
  const assessmentById = new Map(teacherAssessments.map((a) => [a.id, a]));
  let teacherAttempts: any[] = [];
  if (teacherAssessments.length) {
    const { data: rows } = await (admin as any).from("assessment_attempts")
      .select("id, assessment_id, roster_student_id, score, max_score, status, submitted_at, approved_at, teacher_note")
      .eq("student_id", student.userId)
      .in("assessment_id", teacherAssessments.map((a) => a.id))
      .in("status", ["submitted", "approved"])
      .order("submitted_at", { ascending: false }).limit(500);
    teacherAttempts = rows ?? [];
  }
  const membershipByRoster = new Map(memberships.map((m) => [m.rosterId, m]));
  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="bars" title="درجاتك عند كل مدرس"
        description="كل مدرس لوحده بمادته ومجموعته وكودك عنده. الدرجة المعتمدة من مدرسك بتتحفظ هنا، واللي مستنية اعتماد مكتوب عليها كده." className="mt-5" />
      {teachers.length ? (
        <div className="grid" style={{ gap: "1.2rem", marginBottom: "1.2rem" }}>
          {teachers.map((teacher) => {
            const rows = teacherAttempts.filter((attempt) => assessmentById.get(attempt.assessment_id)?.teacher_id === teacher.teacherId);
            const approved = rows.filter((r) => r.status === "approved" && Number(r.max_score) > 0);
            const average = approved.length ? Math.round(approved.reduce((sum, r) => sum + (Number(r.score) / Number(r.max_score)) * 100, 0) / approved.length) : null;
            return (
              <section key={teacher.teacherId} className="card nz-magic-spot" aria-label={`درجاتك عند ${teacher.teacherName}`}>
                <div className="sec-title"><div>
                  <h2>درجاتك عند {teacher.teacherName} — {teacher.subject}</h2>
                  <p className="small muted">{teacher.rows.map((r) => `${r.groupName}: كودك ${r.studentCode}`).join(" • ")}{average !== null ? ` • متوسط المعتمد ${average}٪` : ""}</p>
                </div></div>
                {rows.length ? (
                  <div className="tbl-wrap"><table>
                    <thead><tr><th>التقييم</th><th>المجموعة</th><th>التاريخ</th><th>الدرجة</th><th>الحالة</th><th></th></tr></thead>
                    <tbody>{rows.map((attempt) => {
                      const assessment = assessmentById.get(attempt.assessment_id);
                      const membership = membershipByRoster.get(attempt.roster_student_id);
                      const pct = Number(attempt.max_score) ? Math.round((Number(attempt.score) / Number(attempt.max_score)) * 100) : null;
                      return <tr key={attempt.id}>
                        <td><b>{assessment?.title ?? "تقييم"}</b>{attempt.teacher_note ? <span className="small muted" style={{ display: "block" }}>{attempt.teacher_note}</span> : null}</td>
                        <td>{membership?.groupName ?? "مجموعتك"}</td>
                        <td>{formatDateTimeAr(attempt.approved_at ?? attempt.submitted_at)}</td>
                        <td><span className={`pill ${pct !== null && pct >= 80 ? "green" : pct !== null && pct >= 50 ? "amber" : "rose"} num`}>{toArabicDigits(Number(attempt.score))}/{toArabicDigits(Number(attempt.max_score))}{pct !== null ? ` • ${pct}٪` : ""}</span></td>
                        <td><span className={`pill ${attempt.status === "approved" ? "green" : "amber"}`}>{attempt.status === "approved" ? "معتمدة من مدرسك" : "مستنية اعتماد مدرسك"}</span></td>
                        <td><Link href={`/student/assessments/${attempt.assessment_id}`} className="ghost-btn" style={{ textDecoration: "none" }}>التفاصيل</Link></td>
                      </tr>;
                    })}</tbody>
                  </table></div>
                ) : <p className="small muted">لسه مفيش درجات عند المدرس ده. أول ما تسلّم ويعتمد نتيجتك هتظهر هنا.</p>}
              </section>
            );
          })}
        </div>
      ) : null}
      <div className="sec-title"><div><h2>تدريبك من بنك الأسئلة</h2><p className="small muted">دي نتائج مذاكرتك لوحدك، منفصلة عن درجات مدرسينك.</p></div></div>
      {list.length ? (
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr><th>الاختبار</th><th>المادة / الفصل</th><th>التاريخ</th><th>النتيجة</th><th></th></tr>
            </thead>
            <tbody>
              {list.map((s) => {
                const pct = s.status === "submitted" && typeof s.score === "number" && s.num_questions
                  ? Math.round((s.score / s.num_questions) * 100) : null;
                return (
                  <tr key={s.id}>
                    <td><b>{subjectLabel(s.subject)}{s.topic ? ` — ${s.topic}` : ""}</b></td>
                    <td>{subjectLabel(s.subject)}{s.topic ? ` — ${s.topic}` : ""}</td>
                    <td>{formatDateTimeAr(s.created_at)}</td>
                    <td>
                      {pct !== null ? (
                        <span className={`pill ${pct >= 80 ? "green" : pct >= 50 ? "amber" : "rose"} num`}>
                          {toArabicDigits(s.score as number)}/{toArabicDigits(s.num_questions)} • {pct}٪
                        </span>
                      ) : (
                        <span className="pill grey">{STATUS[s.status] ?? s.status}</span>
                      )}
                    </td>
                    <td>
                      <Link href={s.status === "submitted" ? `/student/quiz/${s.id}/result` : `/student/quiz/${s.id}`}
                        className="ghost-btn" style={{ textDecoration: "none" }}>
                        التفاصيل
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState demoIcon="bars" title="لسه مفيش نتائج"
          description="ابدأ أول كويز ونتيجته هتظهر هنا."
          action={<Link href="/student/quiz/new" className="btn" style={{ textDecoration: "none" }}>ابدأ أول كويز</Link>} />
      )}
      <Link href="/student/bank" className="btn mt" style={{ textDecoration: "none", display: "inline-flex" }}>
        اختبار جديد من البنك
      </Link>
    </PageShell>
  );
}
