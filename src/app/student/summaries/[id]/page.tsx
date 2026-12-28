import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr } from "@/lib/utils";
import SummaryArticle, { parseSummaryContent } from "@/components/SummaryArticle";
import DemoIcon from "@/components/student/DemoIcon";
import PrintButton from "@/components/PrintButton";
import ReadingProgress from "@/components/visual/ReadingProgress";
import { summarySourceLabel, type SummarySourceKind } from "@/lib/summary-source-core";

export const metadata: Metadata = { title: "ملخص" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string | null;
  kind: string;
  source_kind: SummarySourceKind;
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
    <main style={{ maxWidth: 820, margin: "0 auto" }}>
      <ReadingProgress />
      <div className="no-print back-bar" style={{ justifyContent: "space-between" }}>
        <Link href="/student/summaries" className="back-link" style={{ textDecoration: "none" }}>رجوع لملخصاتي</Link>
        {materialHref ? (
          <Link href={materialHref} className="btn line sm" style={{ textDecoration: "none" }}>
            افتح الملف الأصلي
          </Link>
        ) : null}
      </div>

      <div className="page-head no-print">
        <div>
          <h1>{row.topic || row.subject}</h1>
          <p>{row.subject} • {formatDateTimeAr(row.created_at ?? new Date())}</p>
        </div>
        <div className="sp" id="print">
          <PrintButton label="تنزيل / طباعة" />
        </div>
      </div>

      <div className="mt">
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
          <div className="empty">
            <p>
              الملخص ده محفوظ بشكل مش مفهوم. جرّب تعمل ملخص جديد.
            </p>
            <Link href="/student/summaries/new" className="btn" style={{ textDecoration: "none" }}>
              ملخص جديد
            </Link>
          </div>
        )}
      </div>
      <div className="explain no-print">
        <b><DemoIcon name="spark" /> خطوة جاية:</b> حل تدريب سريع على نفس الدرس عشان تثبّت الملخص.
      </div>
      <Link href="/student/bank" className="btn teal no-print" style={{ marginTop: "1rem", textDecoration: "none" }}>
        تدريب على {row.subject}
      </Link>
    </main>
  );
}
