import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, NotebookPen } from "lucide-react";
import { EmptyState, IconTile, StatusPill } from "@/components/dashboard/TeacherUI";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr } from "@/lib/utils";
import SummaryArticle, { parseSummaryContent } from "@/components/SummaryArticle";

export const metadata: Metadata = { title: "ملخص متقدم" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string;
  kind: string;
  source_kind: "file" | "text";
  source_label: string;
  content: unknown;
  verified_quotes: number;
  dropped_quotes: number;
  source_short: boolean;
  created_at: string | null;
}

export default async function TeacherSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requirePermission("summaries.use");
  const admin = createAdminClient();

  const { data } = await admin
    .from("teacher_summaries")
    .select(
      "id, subject, topic, kind, source_kind, source_label, content, verified_quotes, dropped_quotes, source_short, created_at"
    )
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!data) notFound();
  const row = data as unknown as Row;
  const content = parseSummaryContent(row.content);

  return (
    <div className="mx-auto w-full max-w-4xl print:max-w-none print:px-0">
      <div className="no-print">
        <Link href="/dashboard/summaries" className="link-quiet min-h-11">
          <ArrowRight size={15} aria-hidden="true" />
          رجوع لمولّد الملخصات
        </Link>
        <div className="card mt-2 flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
          <IconTile icon={NotebookPen} tone="violet" size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold text-ink">{row.topic}</h1>
            <p className="text-xs leading-5 text-ink-muted">
              {row.subject} · {formatDateTimeAr(row.created_at ?? new Date())}
            </p>
          </div>
          <StatusPill tone="violet" dot={false}>
            {row.source_kind === "file" ? "من ملف" : "من نص"}
          </StatusPill>
        </div>
      </div>

      <div className="mt-4">
        {content ? (
          <SummaryArticle
            content={content}
            kind={row.kind}
            audience="teacher"
            sourceKind={row.source_kind}
            sourceLabel={row.source_label}
            verifiedQuotes={row.verified_quotes}
            droppedQuotes={row.dropped_quotes}
            shortSource={row.source_short}
          />
        ) : (
          <section className="card">
            <EmptyState
              icon={NotebookPen}
              tone="danger"
              title="الملخص ده محفوظ بشكل مش مفهوم"
              body="مش هنعرض محتوى مش متأكدين منه. جرّب تعمل ملخص جديد من نفس المصدر."
              action={
                <Link href="/dashboard/summaries" className="btn-primary">
                  ملخص جديد
                </Link>
              }
            />
          </section>
        )}
      </div>
    </div>
  );
}
