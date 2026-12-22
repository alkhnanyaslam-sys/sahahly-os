import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr } from "@/lib/utils";
import SummaryArticle, { parseSummaryContent } from "@/components/SummaryArticle";
import StudentBack from "@/components/student/StudentBack";

export const metadata: Metadata = { title: "ملخص" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string | null;
  kind: string;
  source_kind: "material" | "topic";
  source_material_id: string | null;
  source_label: string;
  content: unknown;
  verified_quotes: number;
  dropped_quotes: number;
  source_short: boolean;
  created_at: string | null;
}

export default async function StudentSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data } = await admin
    .from("student_summaries")
    .select(
      "id, subject, topic, kind, source_kind, source_material_id, source_label, content, verified_quotes, dropped_quotes, source_short, created_at"
    )
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!data) notFound();
  const row = data as unknown as Row;
  const content = parseSummaryContent(row.content);

  // الملف الأصلي لو الملخص منه: الطالب لازم يقدر يوصل للمصدر نفسه.
  const materialHref =
    row.source_kind === "material" && row.source_material_id
      ? `/student/material/${row.source_material_id}`
      : null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 print:max-w-none print:px-0">
      <div className="mb-3">
        <StudentBack fallback="/student/summaries" />
      </div>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href="/student/summaries" className="tap gap-1.5 text-sm font-semibold text-sky-800">
          <ArrowRight size={15} aria-hidden="true" />
          رجوع لملخصاتي
        </Link>
        {materialHref ? (
          <Link href={materialHref} className="text-sm font-semibold text-sky-800">
            افتح الملف الأصلي
          </Link>
        ) : null}
      </div>

      <p className="no-print mt-2 text-xs text-ink-muted">
        {row.subject}
        {row.topic ? ` · ${row.topic}` : ""} · {formatDateTimeAr(row.created_at ?? new Date())}
      </p>

      <div className="mt-4">
        {content ? (
          <SummaryArticle
            content={content}
            kind={row.kind}
            sourceKind={row.source_kind}
            sourceLabel={row.source_label}
            shortSource={row.source_short}
            verifiedQuotes={row.verified_quotes}
            droppedQuotes={row.dropped_quotes}
          />
        ) : (
          <div className="rounded-card border border-line bg-white p-6">
            <p className="text-sm leading-7 text-ink-soft">
              الملخص ده محفوظ بشكل مش مفهوم. جرّب تعمل ملخص جديد.
            </p>
            <Link href="/student/summaries/new" className="btn-student mt-4 px-5 py-2.5">
              ملخص جديد
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
