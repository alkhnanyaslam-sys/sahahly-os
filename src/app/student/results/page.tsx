import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, subjectLabel, toArabicDigits } from "@/lib/utils";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "سجل النتائج" };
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
  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader icon={History} demoIcon="bars" tone="blue" title="سجل النتائج"
        description="كل الكويزات وجولات الامتحان اللي خلصتها." className="mt-5" />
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
        <EmptyState icon={History} demoIcon="bars" tone="teal" title="لسه مفيش نتائج"
          description="ابدأ أول كويز ونتيجته هتظهر هنا."
          action={<Link href="/student/quiz/new" className="btn" style={{ textDecoration: "none" }}>ابدأ أول كويز</Link>} />
      )}
      <Link href="/student/bank" className="btn mt" style={{ textDecoration: "none", display: "inline-flex" }}>
        اختبار جديد من البنك
      </Link>
    </PageShell>
  );
}
