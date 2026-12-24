import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import {
  bankTable,
  loadSourceBooks,
  tableOf,
  type AnyQuery,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateAr, formatNumber } from "@/lib/utils";
import { PageHead, Stat, Tone } from "@/components/owner/ui";

export const metadata: Metadata = { title: "مركز الجودة" };
export const dynamic = "force-dynamic";

type Admin = ReturnType<typeof createAdminClient>;

/** عدّ رأس آمن: exact للمفهرس/الصغير، estimated لغير المفهرس حمايةً للقاعدة. */
async function headCount(query: AnyQuery): Promise<number | null> {
  const { count, error } = await query.abortSignal(ownerTimeout(10000));
  if (error || typeof count !== "number") return null;
  return count;
}

function bankCount(admin: Admin, mode: "exact" | "estimated"): AnyQuery {
  return bankTable(admin).select("id", { count: mode, head: true });
}

interface Issue {
  key: string;
  title: string;
  priority: "عالية" | "متوسطة" | "منخفضة";
  count: number | null;
  countNote: string;
  href: string;
  description: string;
}

export default async function OwnerQualityPage() {
  await requireAdminScope("content.review");
  const admin = createAdminClient();

  const [
    heldCount,
    missingCount,
    noExplanationCount,
    noTopicCount,
    missingFigureCount,
    noCorrectIndexCount,
    duplicateCount,
    stagingReviewCount,
    stagingAnswerCount,
    bookDefectsCount,
    sourceBooks,
    printableCache,
    subjectsCache,
    heldReasons,
  ] = await Promise.all([
    headCount(bankCount(admin, "exact").eq("answer_status", "held")),
    headCount(bankCount(admin, "exact").eq("answer_status", "missing")),
    headCount(bankCount(admin, "estimated").is("explanation", null)),
    headCount(bankCount(admin, "estimated").is("topic", null)),
    headCount(
      bankCount(admin, "estimated")
        .eq("needs_figure", true)
        .or("figures.is.null,figures.eq.[]")
    ),
    headCount(
      bankCount(admin, "estimated").eq("format", "mcq").is("correct_index", null)
    ),
    headCount(
      tableOf(admin, "v_duplicate_option_rows").select("id", {
        count: "estimated",
        head: true,
      })
    ),
    headCount(
      tableOf(admin, "question_staging")
        .select("id", { count: "exact", head: true })
        .eq("status", "needs_review")
    ),
    headCount(
      tableOf(admin, "question_staging")
        .select("id", { count: "exact", head: true })
        .eq("status", "needs_answer")
    ),
    headCount(
      tableOf(admin, "book_defects").select("id", { count: "exact", head: true })
    ),
    loadSourceBooks(admin),
    tableOf(admin, "printable_counts_cache")
      .select("subject, printable, waiting, computed_at")
      .eq("gate_open", false)
      .limit(200)
      .abortSignal(ownerTimeout()),
    tableOf(admin, "bank_subjects_cache")
      .select("subject, count, computed_at")
      .limit(200)
      .abortSignal(ownerTimeout()),
    // أسباب الحجز: عيّنة محدودة من المحجوز فقط (مفهرس بالحالة) وتجميع في الذاكرة.
    bankTable(admin)
      .select("hold_reason")
      .eq("answer_status", "held")
      .limit(3000)
      .abortSignal(ownerTimeout(10000)),
  ]);

  const unlicensedBooks = sourceBooks.rows.filter((book) => {
    const license = (book.license_status ?? "unknown").toLowerCase();
    return license === "unknown" || license === "unlicensed" || license === "";
  });

  const reasonCounts = new Map<string, number>();
  if (!heldReasons.error && Array.isArray(heldReasons.data)) {
    for (const row of heldReasons.data as { hold_reason: string | null }[]) {
      const reason = row.hold_reason?.trim() || "بلا سبب مسجل";
      reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
    }
  }
  const topReasons = [...reasonCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const heldSampleSize = Array.isArray(heldReasons.data) ? heldReasons.data.length : 0;

  const printableRows =
    !printableCache.error && Array.isArray(printableCache.data) ? printableCache.data : [];
  const printableTotal = printableRows.reduce(
    (sum: number, row: { printable: number }) => sum + Number(row.printable ?? 0),
    0
  );
  const waitingTotal = printableRows.reduce(
    (sum: number, row: { waiting: number }) => sum + Number(row.waiting ?? 0),
    0
  );
  const cacheComputedAt =
    printableRows.length > 0 ? (printableRows[0].computed_at as string | null) : null;

  const subjectRows =
    !subjectsCache.error && Array.isArray(subjectsCache.data) ? subjectsCache.data : [];
  const bankCacheTotal = subjectRows.reduce(
    (sum: number, row: { count: number }) => sum + Number(row.count ?? 0),
    0
  );

  const issues: Issue[] = [
    {
      key: "held",
      title: "أسئلة محجوزة (held)",
      priority: "عالية",
      count: heldCount,
      countNote: "عدّ دقيق مفهرس بالحالة",
      href: "/owner/questions?answer_status=held",
      description: "خارج خدمة الطالب والمدرس حتى تُراجع وتُلغى حجوزتها لمصدر موثّق.",
    },
    {
      key: "missing",
      title: "بدون إجابة موثوقة (missing)",
      priority: "عالية",
      count: missingCount,
      countNote: "عدّ دقيق مفهرس بالحالة",
      href: "/owner/questions?answer_status=missing",
      description: "لا تُخدم حتى تُستكمل إجابتها وتُوثّق حالتها.",
    },
    {
      key: "missing_figure",
      title: "يحتاج صورة وبلا صورة مرفقة",
      priority: "عالية",
      count: missingFigureCount,
      countNote: "عدّ تقديري حمايةً للقاعدة",
      href: "/owner/questions?issue=missing_figure",
      description: "محجوبة عن الطباعة والخدمة بقاعدة الشكل حتى تُرفق صورتها.",
    },
    {
      key: "duplicate_options",
      title: "اختيارات مكررة نصًا",
      priority: "عالية",
      count: duplicateCount,
      countNote: duplicateCount === null ? "الـview غير متاحة في هذه البيئة" : "من v_duplicate_option_rows",
      href: "/owner/questions?issue=duplicate_options",
      description: "اختياران متطابقان يربكان الطالب والتصحيح — تحتاج إصلاحًا يدويًا.",
    },
    {
      key: "no_correct_index",
      title: "اختيار من متعدد بلا فهرس إجابة",
      priority: "عالية",
      count: noCorrectIndexCount,
      countNote: "عدّ تقديري حمايةً للقاعدة",
      href: "/owner/questions?issue=no_correct_index&format=mcq",
      description: "لا يدخل جولة مصححة بلا مفتاح.",
    },
    {
      key: "no_explanation",
      title: "بلا شرح",
      priority: "متوسطة",
      count: noExplanationCount,
      countNote: "عدّ تقديري (explanation فارغ)",
      href: "/owner/questions?issue=no_explanation",
      description: "النشر من مركز المالك يشترط شرحًا؛ القديم بلا شرح يحتاج استكمالًا.",
    },
    {
      key: "no_topic",
      title: "غير مصنّف (موضوع فارغ)",
      priority: "متوسطة",
      count: noTopicCount,
      countNote: "عدّ تقديري حمايةً للقاعدة",
      href: "/owner/questions?issue=no_topic",
      description: "لا يظهر في تصفح الفصول حتى يُصنّف.",
    },
    {
      key: "unlicensed_books",
      title: "مصادر بنك بلا ترخيص موثّق",
      priority: "عالية",
      count: sourceBooks.error ? null : unlicensedBooks.length,
      countNote: sourceBooks.error ?? "من سجل source_books",
      href: "/owner/books?tab=sources",
      description: "أسئلتها محجوبة عن الطالب العادي حتى يصل مستند الترخيص.",
    },
    {
      key: "staging",
      title: "staging بانتظار مراجعة",
      priority: "متوسطة",
      count:
        stagingReviewCount === null && stagingAnswerCount === null
          ? null
          : (stagingReviewCount ?? 0) + (stagingAnswerCount ?? 0),
      countNote:
        stagingReviewCount === null && stagingAnswerCount === null
          ? "جدول question_staging غير متاح في هذه البيئة"
          : `مراجعة ${formatNumber(stagingReviewCount ?? 0)} · بلا إجابة ${formatNumber(stagingAnswerCount ?? 0)}`,
      href: "/owner/ingestion",
      description: "أسئلة مستخرجة لم تُرقَّ للبنك بعد (needs_review / needs_answer).",
    },
    {
      key: "book_defects",
      title: "عيوب كتب مسجلة (book_defects)",
      priority: "متوسطة",
      count: bookDefectsCount,
      countNote: bookDefectsCount === null ? "الجدول غير متاح في هذه البيئة" : "عدّ دقيق",
      href: "/owner/books?tab=sources",
      description: "اختلافات مفتاح/شرح موثقة في المصادر — راجعها قبل أي نشر منها.",
    },
  ];

  const priorityTone = (priority: Issue["priority"]) =>
    priority === "عالية" ? "danger" : priority === "متوسطة" ? "warning" : "quiet";

  return (
    <div className="space-y-5">
      <PageHead
        title="مركز الجودة"
        description="تقارير حقيقية بعدّادات آمنة: دقيقة على الأعمدة المفهرسة، وتقديرية موسومة لغير المفهرسة، ومن الكاش حيث يوجد. لا تعديل بالتخمين — كل مشكلة تفتح قائمة مفلترة جاهزة للمراجعة اليدوية."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="قابل للخدمة للطالب العادي (كاش)"
          value={printableRows.length > 0 ? printableTotal : "غير متاح"}
          detail={
            cacheComputedAt
              ? `آخر حساب ${formatDateAr(cacheComputedAt)}`
              : "printable_counts_cache فارغ"
          }
        />
        <Stat
          label="بانتظار الاستكمال (كاش)"
          value={printableRows.length > 0 ? waitingTotal : "غير متاح"}
          detail="منشور الحالة لكنه محجوب بقاعدة جودة"
        />
        <Stat
          label="أسئلة قابلة للتصحيح بالمواد (كاش)"
          value={subjectRows.length > 0 ? bankCacheTotal : "غير متاح"}
          detail="bank_subjects_cache — ليس إجمالي البنك الخام"
        />
        <Stat
          label="محجوزة held"
          value={heldCount ?? "غير متاح"}
          detail="خارج الخدمة حتى المراجعة"
          href="/owner/questions?answer_status=held"
        />
      </div>

      <section className="card overflow-x-auto" aria-label="مشكلات الجودة">
        <table className="table-clean min-w-[860px]">
          <thead>
            <tr>
              <th>المشكلة</th>
              <th>الأولوية</th>
              <th>العدد</th>
              <th>طريقة العدّ</th>
              <th>الإجراء</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => (
              <tr key={issue.key}>
                <td>
                  <p className="font-bold text-ink">{issue.title}</p>
                  <p className="mt-1 max-w-md text-xs leading-5 text-ink-muted">
                    {issue.description}
                  </p>
                </td>
                <td>
                  <Tone tone={priorityTone(issue.priority)}>{issue.priority}</Tone>
                </td>
                <td className="text-lg font-extrabold tabular-nums text-ink">
                  {issue.count === null ? "غير متاح" : formatNumber(issue.count)}
                </td>
                <td className="text-xs text-ink-muted">{issue.countNote}</td>
                <td>
                  <Link href={issue.href} className="btn btn-secondary">
                    فتح القائمة <ArrowLeft size={15} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-5" aria-label="أسباب الحجز">
        <h2 className="font-extrabold text-ink">المحجوزة بأسبابها</h2>
        <p className="mt-1 text-sm text-ink-muted">
          تجميع من عيّنة محدودة ({formatNumber(heldSampleSize)} صف محجوز كحد أقصى 3,000)
          حمايةً للقاعدة — إن تجاوز المحجوز العيّنة فالأعداد جزئية.
        </p>
        {topReasons.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">لا أسباب حجز مقروءة حاليًا.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {topReasons.map(([reason, count]) => (
              <li key={reason} className="flex items-center justify-between gap-3 py-2">
                <Link
                  href={`/owner/questions?answer_status=held&hold_reason=${encodeURIComponent(reason)}`}
                  className="font-semibold text-ink hover:text-brand-deep dark:hover:text-blue-300"
                >
                  {reason}
                </Link>
                <span className="font-extrabold tabular-nums text-ink">
                  {formatNumber(count)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
