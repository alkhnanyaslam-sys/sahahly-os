import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { kindLabel } from "@/lib/summary-kinds";
import PageHeader from "@/components/dashboard/PageHeader";
import { EmptyState, IconTile, SectionCard } from "@/components/dashboard/TeacherUI";
import TeacherSummaryGenerator from "@/components/dashboard/TeacherSummaryGenerator";

export const metadata: Metadata = { title: "مولّد الملخصات" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string;
  source_kind: string;
  source_label: string;
  created_at: string | null;
}

export default async function TeacherSummariesPage() {
  await requireFullAccess();
  const auth = await requirePermission("summaries.use");
  const admin = createAdminClient();

  const [teacherResult, listResult] = await Promise.all([
    admin.from("teachers").select("subject").eq("id", auth.teacherId).maybeSingle<{ subject: string | null }>(),
    admin
      .from("teacher_summaries")
      .select("id, subject, topic, source_kind, source_label, created_at")
      .eq("teacher_id", auth.teacherId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const rows = (listResult.data ?? []) as unknown as Row[];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={NotebookPen}
        tone="violet"
        title="مولّد الملخصات"
        subtitle="ملخص متقدم ودقيق مبني على مادتك: من ملف عندك على المنصة، أو نص تلصقه، أو ملف ترفعه. ومعه خطة شرح ونقط تصحيح."
      />

      <TeacherSummaryGenerator
        teacherId={auth.teacherId}
        teacherSubject={String(teacherResult.data?.subject ?? "")}
      />

      <SectionCard title="ملخصاتك" subtitle="كل ملخص اتولّد من مادتك واتحفظ على حسابك" icon={NotebookPen} tone="violet">
        {rows.length === 0 ? (
          <EmptyState icon={NotebookPen} tone="violet" title="لسه مفيش ملخصات" body="ابدأ بواحد من المولّد فوق، وهيتحفظ هنا." />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const dir = bidi(row.topic);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-surface-muted sm:px-5">
                  <IconTile icon={NotebookPen} tone="violet" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className={`font-extrabold text-ink ${dir.align}`} dir={dir.dir}>
                      {row.topic}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {row.subject} · ملخص {kindLabel("advanced")} ·{" "}
                      {row.source_kind === "file" ? "من ملف" : "من نص"} ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <Link href={`/dashboard/summaries/${row.id}`} className="btn-secondary">
                    افتح
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
