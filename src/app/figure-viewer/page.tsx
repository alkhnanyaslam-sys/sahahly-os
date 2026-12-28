import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { signFigurePaths, figurePathsOf } from "@/lib/quiz-figures";
import { getStudentContext } from "@/lib/student-auth";
import { adminHasScope, getAuthContext, getPlatformAdmin } from "@/lib/auth";
import { canReadBooks } from "@/lib/books-gate";
import { sourceAllowedForStudent, studentSourceGate } from "@/lib/source-books";
import { PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";
import { personalizationFor } from "@/lib/student-personalization";
import {
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * عارض شكل السؤال بالحجم الكامل.
 *
 * الشكل في الكويز بيتعرض بعرض الكارت ومحدود الارتفاع، فشكل عريض (٣٨٣٥×٩٩٠ مثلاً)
 * بييجي على موبايل ٣٦٠ بارتفاع ٨٦ بكسل — مش مقروء، ومفيش فيه حاجة تدوس عليها.
 * الصفحة دي بتعرض الصورة بعرضها الطبيعي جوه صندوق بيتزحلق أفقيًا، فالطالب يقراها
 * من أولها لآخرها. المسار بيتوقّع هنا، ومفيش رابط موقّع بيتخزن في أي مكان.
 *
 * وفيها سقف: العرض المرسوم مبيعدّيش ٣ أمثال عرض الشاشة. صورة مقصوصة من كتاب
 * عرضها ٣٨٣٥ بكسل معناها ~١١ شاشة موبايل وكل رسمة لوحدها ~٣ شاشات — ده مش
 * "بيتقري بالتزحلق"، ده بيتقري بالـpinch، والـpinch مش حل لسؤال في امتحان.
 * السقف بيخلّي الرسمة الواحدة ~٢٧٠ بكسل، والزحلق معقول.
 *
 * الإغلاق (تدقيق 22 ديسمبر 2026): قبل كده أي حد معاه مسار `figs/...` كان
 * بياخد رابط موقّع من غير دخول ومن غير ما يكون الشكل بتاع سؤال ظاهر له أصلًا.
 * دلوقتي التوقيع مشروط بثلاثة، والفشل في أي واحد بيقفل مش بيفتح:
 *   1. جلسة موثّقة: طالب، أو مدرس/مساعد، أو مالك المنصة.
 *   2. صف حقيقي في `question_bank` بيحمل المسار ده في `figures` وبيعدّي
 *      نفس حكم البوابة (`isPrintable` + حالة إجابة قابلة للخدمة).
 *   3. بوابة المصدر: كتاب مقفول `serving=false` بره للكل، والطالب العادي
 *      يشوف شكل الوزاري الرسمي والأصلي الداخلي والمرخّص الموثّق بس —
 *      التجاري غير الموثّق بره (نفس قاعدة بنك الطالب بالحرف، lib/source-books).
 */

function safePath(value: string | undefined): string {
  const path = typeof value === "string" ? value.trim() : "";
  if (!path.startsWith("figs/")) return "";
  if (path.includes("..") || path.length > 200) return "";
  return path;
}

interface FigureRow {
  id: string;
  subject: string | null;
  language: string | null;
  question: string;
  options: unknown;
  options_latex: unknown;
  figures: unknown;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  answer_status: string;
  model_answer: string | null;
  parts: unknown;
  answer_confirmed: boolean | null;
  row_state: string | null;
  correct_index: number | null;
  preferred: boolean | null;
  passage_id: string | null;
  source_book: string | null;
  figure_quarantined: boolean | null;
  key_multi: boolean | null;
  grade?: number | null;
  system?: string | null;
  track?: string | null;
}

/** هل فيه صف ظاهر لصاحب الجلسة دي بيملك الشكل ده فعلًا؟ أي خطأ = لا. */
async function figureServable(
  path: string,
  email: string | null,
  studentScope: StudentGradeScope | null
): Promise<boolean> {
  const admin = createAdminClient();
  let gate;
  try {
    gate = await studentSourceGate(admin);
  } catch {
    return false;
  }
  const { data, error } = await admin
    .from("question_bank")
    .select(
      "id, subject, language, grade, system, track, question, options, options_latex, figures, has_figure, needs_figure, answer_status, model_answer, parts, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book, figure_quarantined, key_multi"
    )
    .contains("figures", [{ path }])
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .limit(20);
  if (error || !data) return false;

  const gateOpen = canReadBooks(email);
  return (data as unknown as FigureRow[]).some((row) => {
    // الاحتواء في jsonb ممكن يطابق كائن أكبر؛ المسار لازم يكون مذكور بالحرف.
    if (!figurePathsOf(row.figures).includes(path)) return false;
    if (!sourceAllowedForStudent(row.source_book, gate, gateOpen)) return false;
    // بُعد الصف (هجرة 062): الطالب يشوف شكل سؤال من منهجه بس؛
    // المدرس/المالك بلا نطاق صف زي ما كانوا.
    if (studentScope && !rowVisibleToScope(row, studentScope)) return false;
    return isPrintable(row as unknown as BankQuestion, true).ok;
  });
}

export default async function FigureViewerPage({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const params = await searchParams;
  const path = safePath(params?.path);

  const student = await getStudentContext().catch(() => null);
  const teacher = student ? null : await getAuthContext().catch(() => null);
  const platformAdmin = student || teacher ? null : await getPlatformAdmin().catch(() => null);
  // الطاقم الإداري يحتاج نطاق المحتوى، وبوابة الكتب (BOOKS_GATE) زي ما هي:
  // أشكال المصادر التجارية للمالك بس مهما كان الدور.
  const owner =
    platformAdmin &&
    (platformAdmin.role === "owner" || adminHasScope(platformAdmin, "content.view"))
      ? platformAdmin
      : null;
  if (!student && !teacher && !owner) redirect("/student/login");
  const email = student?.email ?? teacher?.email ?? owner?.email ?? null;

  const admin = createAdminClient();
  const studentScope = student
    ? await personalizationFor(student.userId)
        .then((p) => p.gradeScope)
        .catch(() => ({ grade: null, system: null, track: null }))
    : null;
  const servable = path ? await figureServable(path, email, studentScope) : false;
  const signed =
    path && servable ? await signFigurePaths(admin, [path]) : new Map<string, string>();
  const url = path ? signed.get(path) : undefined;

  return (
    <main dir="rtl" className="min-h-screen bg-surface">
      <div className="sticky top-0 z-10 bg-navy px-4 py-3">
        <p className="text-xs font-bold text-blue-100">
          شكل السؤال بالحجم الكامل — اسحبه أفقيًا لو أوسع من الشاشة.
        </p>
      </div>
      {url ? (
        <div className="w-full overflow-x-auto">
          <img
            src={url}
            alt="شكل السؤال"
            style={{ width: "auto", maxWidth: "300vw", height: "auto" }}
            className="block bg-white"
          />
        </div>
      ) : (
        <p className="m-4 rounded-card border border-warning-100 dark:border-warning-700/40 bg-warning-50 dark:bg-warning-700/10 p-3 text-sm text-warning-700 dark:text-warning-100">
          شكل السؤال مش متاح دلوقتي. بلّغ المدرس عن السؤال ده.
        </p>
      )}
    </main>
  );
}
