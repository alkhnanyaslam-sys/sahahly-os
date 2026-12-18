import type { Metadata } from "next";
import Link from "next/link";
import { requireFullAccess, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import { kindLabel } from "@/lib/summary-kinds";
import PageHeader from "@/components/dashboard/PageHeader";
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
    <div className="space-y-6">
      <PageHeader
        title="مولّد الملخصات"
        subtitle="ملخص متقدم ودقيق مبني على مادتك: من ملف عندك على المنصة، أو نص تلصقه، أو ملف ترفعه. ومعه خطة شرح ونقط تصحيح."
      />

      <TeacherSummaryGenerator
        teacherId={auth.teacherId}
        teacherSubject={String(teacherResult.data?.subject ?? "")}
      />

      <section className="rounded-card border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-bold text-ink">ملخصاتك</h2>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted">لسه مفيش ملخصات. ابدأ بواحد من فوق.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const dir = bidi(row.topic);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className={`font-semibold text-ink ${dir.align}`} dir={dir.dir}>
                      {row.topic}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {row.subject} · ملخص {kindLabel("advanced")} ·{" "}
                      {row.source_kind === "file" ? "من ملف" : "من نص"} ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <Link href={`/dashboard/summaries/${row.id}`} className="btn-secondary px-3 py-1.5">
                    افتح
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
