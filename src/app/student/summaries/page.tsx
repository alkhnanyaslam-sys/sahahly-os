import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, Sparkles } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import StudentSections from "@/components/student/StudentSections";
import StudentBell from "@/components/student/StudentBell";
import StudentSignOut from "@/components/student/StudentSignOut";
import { SUMMARY_KINDS, STUDENT_SUMMARY_KINDS, kindLabel } from "@/lib/summary-kinds";

export const metadata: Metadata = { title: "ملخصاتي" };
export const dynamic = "force-dynamic";

/** جملة العدد بالعربي الصحيح، لا «3 ملخص محفوظ». */
function countSentence(n: number): string {
  if (n === 0) return "لسه مفيش ملخصات محفوظة.";
  if (n === 1) return "ملخص واحد محفوظ. تقدر تفتحه وتطبعه.";
  if (n === 2) return "ملخصين محفوظين. تقدر تفتح أي واحد وتطبعه.";
  if (n <= 10) return `${toArabicDigits(n)} ملخصات محفوظة. تقدر تفتح أي واحد وتطبعه.`;
  return `${toArabicDigits(n)} ملخصًا محفوظًا. تقدر تفتح أي واحد وتطبعه.`;
}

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
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-sky-800">ملخصاتي</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">ملخص لأي مادة، بالشكل اللي تحتاجه</h1>
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            من ملف رفعته، أو ملخص عام من غير ملف. وكل ملخص بيقول لك مصدره.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <StudentSections variant="bar" />

      <section className="mt-5 rounded-card border border-sky-200/70 bg-sky-50/60 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-sky-900">
          <Sparkles size={16} aria-hidden="true" />
          ملخص جديد
        </h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-3">
          {STUDENT_SUMMARY_KINDS.map((id) => {
            const spec = SUMMARY_KINDS[id];
            return (
              <li key={id} className="rounded-xl bg-white px-3 py-2">
                <p className="text-sm font-bold text-ink">{spec.label}</p>
                <p className="mt-0.5 text-xs leading-5 text-ink-muted">{spec.hint}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{spec.target}</p>
              </li>
            );
          })}
        </ul>
        <Link href="/student/summaries/new" className="btn-student mt-3 w-full py-2.5">
          <Sparkles size={16} aria-hidden="true" />
          اختار المادة والنوع
        </Link>
      </section>

      <section className="mt-4 rounded-card border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-bold text-ink">الملخصات اللي عملتها</h2>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted">
            لسه مفيش ملخصات. ابدأ بواحد من فوق، ولو معاك ملف ارفعه في «موادي» عشان الملخص يطلع منه.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const dir = bidi(row.topic || row.subject);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className={`flex items-center gap-2 font-semibold text-ink ${dir.align}`} dir={dir.dir}>
                      <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
                      <span className="truncate">{row.topic || row.subject}</span>
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {row.subject} · ملخص {kindLabel(row.kind)} ·{" "}
                      {row.source_kind === "material" ? "من ملف" : "عام من غير ملف"} ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <Link href={`/student/summaries/${row.id}`} className="btn-secondary px-3 py-1.5">
                    افتح
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="mt-4 text-center text-xs text-ink-muted">{countSentence(rows.length)}</p>

      <p className="mt-6 text-center">
        <Link href="/student/material" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-800">
          <ArrowLeft size={15} aria-hidden="true" />
          رجوع لموادي
        </Link>
      </p>
    </main>
  );
}
