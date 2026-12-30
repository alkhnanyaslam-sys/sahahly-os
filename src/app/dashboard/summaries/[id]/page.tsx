import DemoIcon from "@/components/dashboard/DemoIcon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, IconTile, StatusPill } from "@/components/dashboard/TeacherUI";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr } from "@/lib/utils";
import SummaryArticle, { parseSummaryContent } from "@/components/SummaryArticle";
import {
  summarySourceLabel,
  teacherSummaryBelongsToSubject,
  type SummarySourceKind,
} from "@/lib/summary-source-core";

export const metadata: Metadata = { title: "ملخص متقدم" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string;
  kind: string;
  source_kind: SummarySourceKind;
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

  const [{ data }, { data: teacher }] = await Promise.all([
    admin
      .from("teacher_summaries")
      .select(
        "id, subject, topic, kind, source_kind, source_label, content, verified_quotes, dropped_quotes, source_short, created_at"
      )
      .eq("id", id)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle(),
    admin
      .from("teachers")
      .select("subject")
      .eq("id", auth.teacherId)
      .maybeSingle<{ subject: string | null }>(),
  ]);

  if (!data) notFound();
  const row = data as unknown as Row;
  // ملخص قديم خارج مادة المدرس الحالية ما يظهرش في قسم مقفول على مادته.
  if (!teacherSummaryBelongsToSubject(teacher?.subject, row.subject)) notFound();
  const content = parseSummaryContent(row.content);

  return (
    <div className="mx-auto w-full max-w-4xl print:max-w-none print:px-0">
      <div className="no-print">
        <Link href="/dashboard/summaries" className="nz-mini-btn min-h-11">
          <DemoIcon name="arrowR" size={15} aria-hidden="true" />
          رجوع لمولد الملخصات
        </Link>
        <div className="nz-tcard mt-2 flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
          <IconTile icon="notebook" tone="violet" size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{row.topic}</h1>
            <p className="text-xs leading-5 text-[light-dark(#5d6d8c,#a9b8d2)]">
              {row.subject} · {formatDateTimeAr(row.created_at ?? new Date())}
            </p>
          </div>
          <StatusPill tone="violet" dot={false}>
            المصدر: {summarySourceLabel(row.source_kind)}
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
          <section className="nz-tcard">
            <EmptyState
              icon="notebook"
              tone="danger"
              title="الملخص ده محفوظ بشكل مش مفهوم"
              body="مش هنعرض محتوى مش متأكدين منه. جرّب تعمل ملخص جديد من نفس المصدر."
              action={
                <Link href="/dashboard/summaries" className="nz-btn nz-sm">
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
