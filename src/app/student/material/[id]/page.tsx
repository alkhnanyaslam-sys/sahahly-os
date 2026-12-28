import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import BrandMark from "@/components/BrandMark";
import { siteConfig } from "@/config/site";
import MaterialSummaryActions from "@/components/students/MaterialSummaryActions";
import { DemoIcon } from "@/components/DemoIcon";
import ReadingProgress from "@/components/visual/ReadingProgress";
import ReadingShell from "@/components/ReadingMode";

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
    <main style={{ maxWidth: 820, margin: "0 auto" }}>
      <ReadingProgress />
      <div className="no-print back-bar">
        <Link href="/student/material" className="back-link" style={{ textDecoration: "none" }}>
          رجوع لملفاتي
        </Link>
      </div>

      <ReadingShell>
      <article className="card mt">
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: ".7rem", borderBottom: "1px solid var(--d-line)", paddingBottom: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: ".5rem" }}>
            <BrandMark className="h-8 w-8" />
            <span dir="ltr" lang="en" className="font-latin text-lg font-bold">
              {siteConfig.name}
            </span>
          </div>
          <p className="small muted" style={{ fontWeight: 600 }}>ملخص مادة</p>
        </header>

        <h1
          className="nz-reading-title-lg"
          style={{ marginTop: "1.2rem", fontWeight: 800 }}
          dir={bidi(summary?.title || row.file_name).dir}
        >
          {summary?.title || row.file_name}
        </h1>
        <p className="small muted" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: ".4rem" }}>
          <DemoIcon name="doc" size={13} />
          {row.file_name} · {toArabicDigits(row.page_count ?? 0)} صفحة ·{" "}
          {formatDateTimeAr(row.created_at ?? new Date())}
        </p>

        {row.text_truncated ? (
          <p className="alert-warning mt-3">
            الملف طويل، والملخص ده بيغطي الجزء الأول منه فقط.
          </p>
        ) : null}

        {!summary ? (
          <div className="mt-6">
            <p className="nz-reading-body-tight text-ink-soft">
              لسه مفيش ملخص للملف ده. الملخص بيتكتب من نص الملف نفسه، من غير أي معلومة من بره.
            </p>
            <MaterialSummaryActions materialId={String(row.id)} hasSummary={false} />
          </div>
        ) : (
          <>
            {summary.overview ? (
              <p
                className={`nz-reading-body mt-5 text-ink-soft ${bidi(summary.overview).align}`}
                dir={bidi(summary.overview).dir}
              >
                {summary.overview}
              </p>
            ) : null}

            {(summary.key_points ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="nz-reading-heading font-bold text-ink">أهم النقاط</h2>
                <ul className="mt-2 space-y-2">
                  {(summary.key_points ?? []).map((point, index) => (
                    <li
                      key={index}
                      dir={bidi(point).dir}
                      className={`nz-reading-body-tight flex gap-2 text-ink-soft ${bidi(point).align}`}
                    >
                      <span className="mt-2 size-1.5 shrink-0 rounded-full" style={{ backgroundColor: "var(--primary)" }} aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(summary.definitions ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="nz-reading-heading font-bold text-ink">مصطلحات</h2>
                <dl className="mt-2 divide-y divide-line rounded-card border border-line">
                  {(summary.definitions ?? []).map((item, index) => (
                    <div
                      key={index}
                      dir={bidi(item.term).dir}
                      className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2 ${bidi(item.term).align}`}
                    >
                      <dt className="nz-reading-body-tight font-bold text-ink">{item.term}</dt>
                      <dd className="nz-reading-body-tight text-ink-soft">{item.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {(summary.formulas ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="nz-reading-heading font-bold text-ink">قوانين</h2>
                <ul className="mt-2 space-y-1.5">
                  {(summary.formulas ?? []).map((formula, index) => (
                    <li
                      key={index}
                      dir={bidi(formula).dir}
                      className={`nz-reading-body-tight rounded-card border border-line bg-surface-muted px-3.5 py-2.5 text-ink ${bidi(formula).align}`}
                    >
                      {formula}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(summary.exam_tips ?? []).length > 0 ? (
              <section className="mt-6">
                <h2 className="nz-reading-heading font-bold text-ink">قبل الامتحان</h2>
                <ul className="mt-2 space-y-2">
                  {(summary.exam_tips ?? []).map((tip, index) => (
                    <li
                      key={index}
                      dir={bidi(tip).dir}
                      className={`nz-reading-body-tight flex gap-2 text-ink-soft ${bidi(tip).align}`}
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

            <footer className="nz-reading-small mt-8 border-t border-line pt-3 text-ink-muted">
              الملخص مكتوب من نص الملف اللي رفعته. راجعه قبل ما تعتمد عليه في المذاكرة.
            </footer>

            <MaterialSummaryActions materialId={String(row.id)} hasSummary subject={summary?.title} />
          </>
        )}
      </article>
      </ReadingShell>
    </main>
  );
}
