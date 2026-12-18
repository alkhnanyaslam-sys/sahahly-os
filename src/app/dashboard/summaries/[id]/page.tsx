import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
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
    <main className="mx-auto w-full max-w-4xl print:max-w-none print:px-0">
      <div className="no-print">
        <Link href="/dashboard/summaries" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700">
          <ArrowRight size={15} aria-hidden="true" />
          رجوع لمولّد الملخصات
        </Link>
        <p className="mt-2 text-xs text-ink-muted">
          {row.subject} · {row.topic} · {formatDateTimeAr(row.created_at ?? new Date())}
        </p>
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
          <div className="rounded-card border border-line bg-white p-6">
            <p className="text-sm leading-7 text-ink-soft">
              الملخص ده محفوظ بشكل مش مفهوم. جرّب تعمل ملخص جديد.
            </p>
            <Link href="/dashboard/summaries" className="btn-student mt-4 px-5 py-2.5">
              ملخص جديد
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
