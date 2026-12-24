import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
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
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={History} demoIcon="bars" tone="blue" title="سجل النتائج"
        description="كل الكويزات وجولات الامتحان اللي خلصتها." className="mt-5" />
      <section className="card mt-5 overflow-hidden" aria-label="نتائجك">
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((s) => (
              <li key={s.id}>
                <Link href={s.status === "submitted" ? `/student/quiz/${s.id}/result` : `/student/quiz/${s.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:px-5">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{subjectLabel(s.subject)}{s.topic ? ` · ${s.topic}` : ""}</p>
                    <p className="text-xs text-ink-muted">{formatDateTimeAr(s.created_at)} · {STATUS[s.status] ?? s.status}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.status === "submitted" && typeof s.score === "number" ? (
                      <span className="text-sm font-extrabold text-ink">{toArabicDigits(s.score)} / {toArabicDigits(s.num_questions)}</span>
                    ) : null}
                    <ArrowLeft size={15} aria-hidden="true" className="text-ink-muted" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={History} tone="teal" className="m-4" title="لسه مفيش نتائج"
            description="ابدأ أول كويز ونتيجته هتظهر هنا."
            action={<Link href="/student/quiz/new" className="btn-primary mt-2 px-5">ابدأ أول كويز</Link>} />
        )}
      </section>
    </PageShell>
  );
}
