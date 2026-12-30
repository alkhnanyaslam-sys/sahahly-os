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
import {
  summarySourceLabel,
  teacherSummaryBelongsToSubject,
} from "@/lib/summary-source-core";

export const metadata: Metadata = { title: "مولد الملخصات" };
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

  const teacherSubject = String(teacherResult.data?.subject ?? "");
  const rows = ((listResult.data ?? []) as unknown as Row[]).filter((row) =>
    teacherSummaryBelongsToSubject(teacherSubject, row.subject)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon="spark"
        title="مولد الملخصات"
        subtitle="اعمل ملخص درس جاهز تبعته لطلابك."
      />

      <TeacherSummaryGenerator
        teacherId={auth.teacherId}
        teacherSubject={teacherSubject}
      />

      <SectionCard title="ملخصاتك" subtitle="كل ملخص اتولّد في مادتك واتحفظ على حسابك، وموسوم بمصدره" icon="spark" tone="violet">
        {rows.length === 0 ? (
          <EmptyState icon="spark" tone="violet" title="لسه مفيش ملخصات" body="ابدأ بواحد من المولّد فوق، وهيتحفظ هنا." />
        ) : (
          <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
            {rows.map((row) => {
              const dir = bidi(row.topic);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[light-dark(#f5f8fd,#16243f)] sm:px-5">
                  <IconTile icon="spark" tone="violet" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className={`font-extrabold text-[light-dark(#0a1e46,#f2f6ff)] ${dir.align}`} dir={dir.dir}>
                      {row.topic}
                    </p>
                    <p className="mt-1 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                      {row.subject} · ملخص {kindLabel("advanced")} ·{" "}
                      المصدر: {summarySourceLabel(row.source_kind)} ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <Link href={`/dashboard/summaries/${row.id}`} className="nz-ghost-btn">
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
