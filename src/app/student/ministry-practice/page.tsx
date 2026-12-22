import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { MINISTRY_SOURCE_BOOK, PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";
import MinistryPracticeClient from "@/components/student/MinistryPracticeClient";
import StudentBack from "@/components/student/StudentBack";

export const metadata: Metadata = { title: "تدريب على أسئلة الوزارة" };
export const dynamic = "force-dynamic";

export default async function MinistryPracticePage() {
  // الوزارة مفتوحة للكل (قرار 21 ديسمبر): مفيش requireStudent هنا عن قصد.
  // الصفحة بتقرا بعدد الأسئلة بس؛ نص السؤال بييجي من الـAPI اللي بيسمح بالزائر.
  const admin = createAdminClient();

  // المواد اللي فيها أسئلة وزارة بلا مفتاح مطبوع — دي اللي بتتدرب هنا.
  // نفس بوابة الـ API بالحرف: لو الاتنين اختلفوا، الصفحة هتقول صفر والـ API
  // هيرجع أسئلة، أو العكس — وده عيب جديد مكان العيب القديم.
  const { data } = await admin
    .from("question_bank")
    .select("subject, figures, needs_figure")
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    // كان هنا `.is("correct_index", null)` — يعني أسئلة الوزارة اللي بلا مفتاح
    // مطبوع بس. المشغّل ملّى مفاتيح الوزارة (1198 صف كلهم عندهم مفتاح)، فكانت
    // الشرط بيرجّع صفر دايمًا والقسم بيقول «غير متاح» في ٩ مواد كاملة.
    .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
    .eq("figure_quarantined", false)
    .like("source_book", `${MINISTRY_SOURCE_BOOK}%`)
    .limit(2000);

  // نفس قاعدة الـAPI: الصف يتشال بس لو محتاج شكل ومفيش شكل مرفوع.
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { subject: string; figures: unknown; needs_figure?: boolean | null }[]) {
    const figureCount = Array.isArray(row.figures) ? row.figures.length : 0;
    if (row.needs_figure === true && figureCount === 0) continue;
    counts.set(row.subject, (counts.get(row.subject) ?? 0) + 1);
  }
  const subjects = [...counts.entries()]
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count);

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <div className="mb-3">
        <StudentBack fallback="/student" />
      </div>
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">تدريب على أسئلة الوزارة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          أسئلة امتحانات الوزارة الرسمية، بمفاتيح الإجابة الرسمية.
        </p>
        <p className="mt-1 text-caption leading-7 text-ink-muted">
          الأسئلة من أوراق الوزارة المنشورة، والإجابة اللي بتتصحح بيها هي إجابة نموذج الوزارة نفسه.
        </p>
      </header>
      {subjects.length === 0 ? (
        <p className="rounded-panel border border-line bg-surface p-4 text-sm leading-8 text-ink-soft">
          جاري الإضافة.
        </p>
      ) : (
        <MinistryPracticeClient subjects={subjects} />
      )}
    </main>
  );
}
