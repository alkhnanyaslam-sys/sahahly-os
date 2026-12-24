import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import StudentSections from "@/components/student/StudentSections";
import { EmptyState, PageHeader, PageShell } from "@/components/student/StudentUI";

export const metadata: Metadata = { title: "واجبات المدرس" };
export const dynamic = "force-dynamic";

/** واجبات المدرس: تكليفات/اختبارات مجموعة الطالب الحقيقية وحالة تسليمها. */
export default async function StudentHomeworkPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const { data: roster } = await admin
    .from("students").select("group_id")
    .eq("portal_user_id", student.userId)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{ group_id: string | null }>();

  let items: { id: string; title: string; deadline: string | null; count: number;
    attempt: { score: number; max_score: number; status: string } | null }[] = [];
  if (roster?.group_id) {
    const { data: rows } = await admin
      .from("assessments").select("id, title, deadline")
      .eq("group_id", roster.group_id).is("archived_at", null)
      .order("created_at", { ascending: false }).limit(50)
      .abortSignal(AbortSignal.timeout(5000));
    const ids = (rows ?? []).map((r) => r.id);
    if (ids.length) {
      const [{ data: q }, { data: a }] = await Promise.all([
        admin.from("assessment_questions").select("assessment_id").in("assessment_id", ids).abortSignal(AbortSignal.timeout(5000)),
        admin.from("assessment_attempts").select("assessment_id, score, max_score, status")
          .eq("student_id", student.userId).in("assessment_id", ids).abortSignal(AbortSignal.timeout(5000)),
      ]);
      const counts = new Map<string, number>();
      for (const r of q ?? []) counts.set(r.assessment_id as string, (counts.get(r.assessment_id as string) ?? 0) + 1);
      const attempts = new Map((a ?? []).map((r) => [r.assessment_id as string,
        { score: Number(r.score), max_score: Number(r.max_score), status: r.status as string }]));
      items = (rows ?? []).map((r) => ({ id: r.id, title: r.title as string,
        deadline: (r.deadline as string | null) ?? null, count: counts.get(r.id) ?? 0,
        attempt: attempts.get(r.id) ?? null })).filter((i) => i.count > 0);
    }
  }
  return (
    <PageShell>
      <StudentSections variant="bar" className="mt-4" />
      <PageHeader icon={ClipboardCheck} demoIcon="clipboard" tone="violet" title="واجبات واختبارات المدرس"
        description="اللي مدرسينك بعتوه ليك — سلّم قبل الموعد." className="mt-5" />
      <section className="card mt-5 overflow-hidden" aria-label="واجباتك">
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.id}>
                <Link href={`/student/assessments/${item.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:px-5">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{item.title}</p>
                    <p className="text-xs text-ink-muted">{toArabicDigits(item.count)} سؤال
                      {item.deadline ? ` · آخر ميعاد ${formatDateTimeAr(item.deadline)}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.attempt ? <span className="text-sm font-extrabold text-ink">
                      {toArabicDigits(item.attempt.score)} / {toArabicDigits(item.attempt.max_score)}</span> : null}
                    <span className={item.attempt ? "badge-success" : "badge-teal"}>
                      {item.attempt ? (item.attempt.status === "approved" ? "معتمد" : "اتسلّم") : "لسه ماحلّوش"}</span>
                    <ArrowLeft size={15} aria-hidden="true" className="text-ink-muted" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ClipboardCheck} tone="blue" className="m-4" title="مفيش واجبات دلوقتي"
            description={roster?.group_id
              ? "أول ما مدرسك يبعت تكليف لمجموعتك هيظهر هنا."
              : "حسابك مش مربوط بمجموعة عند مدرس لسه. انضم لمدرسك برابط الدعوة وهتظهر واجباته هنا."}
            action={<Link href="/student/join-teacher" className="btn-primary mt-2 px-5">الانضمام لمدرس</Link>} />
        )}
      </section>
    </PageShell>
  );
}
