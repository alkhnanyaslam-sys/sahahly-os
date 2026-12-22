import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { countSentence, formatDateTimeAr } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import StudentSections from "@/components/student/StudentSections";
import StudentBell from "@/components/student/StudentBell";
import { SUMMARY_KINDS, STUDENT_SUMMARY_KINDS, kindLabel } from "@/lib/summary-kinds";

export const metadata: Metadata = { title: "ملخصاتي" };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  subject: string;
  topic: string | null;
  kind: string;
  source_kind: string;
  source_label: string;
  created_at: string | null;
}

export default async function SummariesPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const { data } = await admin
    .from("student_summaries")
    .select("id, subject, topic, kind, source_kind, source_label, created_at")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(30);

  const rows = (data ?? []) as unknown as Row[];

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <StudentSections variant="bar" />
      <header className="mt-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-caption font-semibold text-ink-muted">ملخصاتي</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">ملخص لأي مادة، بالشكل اللي تحتاجه</h1>
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            من ملف رفعته، أو ملخص عام من غير ملف. وكل ملخص بيقول لك مصدره.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
                  </div>
      </header>


      <section className="mt-5 card p-5">
        <h2 className="text-base font-bold text-ink">ملخص جديد</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-3">
          {STUDENT_SUMMARY_KINDS.map((id) => {
            const spec = SUMMARY_KINDS[id];
            return (
              <li key={id} className="rounded-card border border-line bg-surface px-3 py-3">
                <p className="text-sm font-bold text-ink">{spec.label}</p>
                <p className="mt-0.5 text-xs leading-5 text-ink-muted">{spec.hint}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{spec.target}</p>
              </li>
            );
          })}
        </ul>
        <Link href="/student/summaries/new" className="btn-primary mt-3 w-full">
          اختار المادة والنوع
        </Link>
      </section>

      <section className="mt-4 card">
        <h2 className="border-b border-line px-4 py-3.5 text-base font-bold text-ink sm:px-5">الملخصات اللي عملتها</h2>
        {rows.length === 0 ? (
          <div className="empty-state m-4">
            <p className="text-sm font-semibold text-ink">لسه مفيش ملخصات</p>
            <p className="text-sm leading-7">ابدأ بواحد من فوق، ولو معاك ملف ارفعه في «موادي» عشان الملخص يطلع منه.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const dir = bidi(row.topic || row.subject);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <p className={`font-semibold text-ink ${dir.align}`} dir={dir.dir}>
                      <span className="break-words">{row.topic || row.subject}</span>
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {row.subject} · ملخص {kindLabel(row.kind)} ·{" "}
                      {row.source_kind === "material" ? "من ملف" : "عام من غير ملف"} ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <Link href={`/student/summaries/${row.id}`} className="btn-secondary px-3">
                    افتح
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="mt-4 text-center text-xs text-ink-muted">
        {countSentence(rows.length, {
          none: "لسه مفيش ملخصات محفوظة.",
          one: "ملخص واحد محفوظ. تقدر تفتحه وتطبعه.",
          two: "ملخصين محفوظين. تقدر تفتح أي واحد وتطبعه.",
          few: "{n} ملخصات محفوظة. تقدر تفتح أي واحد وتطبعه.",
          many: "{n} ملخصًا محفوظًا. تقدر تفتح أي واحد وتطبعه.",
        })}
      </p>

      <p className="mt-6 text-center">
        <Link href="/student/material" className="link-quiet tap">
          <ArrowLeft size={15} aria-hidden="true" />
          رجوع لموادي
        </Link>
      </p>
    </main>
  );
}
