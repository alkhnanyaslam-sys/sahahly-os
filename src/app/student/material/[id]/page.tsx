import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, FileText } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import BrandMark from "@/components/BrandMark";
import { siteConfig } from "@/config/site";
import MaterialSummaryActions from "@/components/students/MaterialSummaryActions";
import StudentBack from "@/components/student/StudentBack";

export const metadata: Metadata = { title: "ملخص المادة" };
export const dynamic = "force-dynamic";

interface SummaryShape {
  title?: string;
  overview?: string;
  key_points?: string[];
  definitions?: { term: string; meaning: string }[];
  formulas?: string[];
  exam_tips?: string[];
}

export default async function MaterialSummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data: row } = await admin
    .from("student_materials")
    .select("id, file_name, page_count, text_state, text_truncated, summary, created_at")
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!row) notFound();

  let summary: SummaryShape | null = null;
  if (row.summary) {
    try {
      summary = JSON.parse(String(row.summary)) as SummaryShape;
    } catch {
      summary = null;
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 print:max-w-none print:px-0">
      <div className="mb-3">
        <StudentBack fallback="/student/material" />
      </div>
      <p className="no-print">
        <Link href="/student/material" className="tap gap-1.5 text-sm font-semibold text-sky-800">
          <ArrowRight size={15} aria-hidden="true" />
          رجوع لملفاتي
        </Link>
      </p>

      <article className="mt-4 rounded-card border border-line bg-white p-6 print:border-0 print:p-0">
        <header className="flex items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-center gap-2 text-sky-800">
            <BrandMark className="h-8 w-8" />
            <span dir="ltr" lang="en" className="font-latin text-lg font-bold">
              {siteConfig.name}
            </span>
          </div>
          <p className="text-xs font-semibold text-ink-muted">ملخص مادة</p>
        </header>

        <h1
          className="mt-5 text-2xl font-bold leading-snug text-ink"
          dir={bidi(summary?.title || row.file_name).dir}
        >
          {summary?.title || row.file_name}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <FileText size={13} aria-hidden="true" />
          {row.file_name} · {toArabicDigits(row.page_count ?? 0)} صفحة ·{" "}
          {formatDateTimeAr(row.created_at ?? new Date())}
        </p>

        {row.text_truncated ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
            الملف طويل، والملخص ده بيغطي الجزء الأول منه فقط.
          </p>
        ) : null}

        {!summary ? (
          <div className="mt-6">
            <p className="text-sm leading-7 text-ink-soft">
              لسه مفيش ملخص للملف ده. الملخص بيتكتب من نص الملف نفسه، من غير أي معلومة من بره.
            </p>
            <MaterialSummaryActions materialId={String(row.id)} hasSummary={false} />
          </div>
        ) : (
          <>
            {summary.overview ? (
              <p
                className={`mt-5 text-sm leading-8 text-ink-soft ${bidi(summary.overview).align}`}
                dir={bidi(summary.overview).dir}
              >
                {summary.overview}
              </p>
            ) : null}

            {(summary.key_points ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-base font-bold text-ink">أهم النقاط</h2>
                <ul className="mt-2 space-y-2">
                  {(summary.key_points ?? []).map((point, index) => (
                    <li
                      key={index}
                      dir={bidi(point).dir}
                      className={`flex gap-2 text-sm leading-7 text-ink-soft ${bidi(point).align}`}
                    >
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-sky-600" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(summary.definitions ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-base font-bold text-ink">مصطلحات</h2>
                <dl className="mt-2 divide-y divide-line rounded-xl border border-line">
                  {(summary.definitions ?? []).map((item, index) => (
                    <div
                      key={index}
                      dir={bidi(item.term).dir}
                      className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2 ${bidi(item.term).align}`}
                    >
                      <dt className="text-sm font-bold text-ink">{item.term}</dt>
                      <dd className="text-sm leading-7 text-ink-soft">{item.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {(summary.formulas ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-base font-bold text-ink">قوانين</h2>
                <ul className="mt-2 space-y-1.5">
                  {(summary.formulas ?? []).map((formula, index) => (
                    <li
                      key={index}
                      dir={bidi(formula).dir}
                      className={`rounded-lg bg-surface-muted px-3 py-2 text-sm text-ink ${bidi(formula).align}`}
                    >
                      {formula}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(summary.exam_tips ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="text-base font-bold text-ink">قبل الامتحان</h2>
                <ul className="mt-2 space-y-2">
                  {(summary.exam_tips ?? []).map((tip, index) => (
                    <li
                      key={index}
                      dir={bidi(tip).dir}
                      className={`flex gap-2 text-sm leading-7 text-ink-soft ${bidi(tip).align}`}
                    >
                      <span className="shrink-0 font-semibold">
                        {bidi(tip).dir === "ltr" ? `${index + 1}.` : `${toArabicDigits(index + 1)}.`}
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <footer className="mt-8 border-t border-line pt-3 text-xs text-ink-muted">
              الملخص مكتوب من نص الملف اللي رفعته. راجعه قبل ما تعتمد عليه في المذاكرة.
            </footer>

            <MaterialSummaryActions materialId={String(row.id)} hasSummary subject={summary?.title} />
          </>
        )}
      </article>
    </main>
  );
}
