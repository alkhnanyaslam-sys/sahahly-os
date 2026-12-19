import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, FileText, Sparkles, Upload } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import MaterialUpload from "@/components/students/MaterialUpload";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentSections from "@/components/student/StudentSections";
import StudentBell from "@/components/student/StudentBell";
import { studentPlanFor } from "@/lib/student-plan";

export const metadata: Metadata = { title: "موادي" };
export const dynamic = "force-dynamic";

const STATE_LABELS: Record<string, { label: string; className: string }> = {
  pending: { label: "بيتقرا", className: "badge-sky" },
  ok: { label: "اتقرا", className: "badge-success" },
  scanned: { label: "صور من غير نص", className: "badge-danger" },
  failed: { label: "ما نفعش", className: "badge-danger" },
};

export default async function MaterialPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const plan = await studentPlanFor(student.userId);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { count: monthFiles } = await admin
    .from("student_materials")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .gte("created_at", monthStart.toISOString());

  const { data } = await admin
    .from("student_materials")
    .select("id, file_name, byte_size, page_count, text_state, summary, created_at")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(30);

  const materials = data ?? [];

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-sky-800">موادي</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">ارفع مذكرتك وذاكر منها</h1>
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            PDF من المدرس أو من نوتك. لو الملف صور ممسوحة مش واضحة، هنقولك بصراحة بدل ما نطلع ملخصًا غلط.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <StudentSections variant="bar" />

      <section className="mt-5 rounded-card border border-line bg-white p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <BookOpen size={16} className="text-sky-700" aria-hidden="true" />
          كتب الوزارة
        </h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          كتابك المدرسي الرسمي لمرحلتك وصفّك، بيفتح من موقع الوزارة نفسه.
        </p>
        <Link href="/library" className="btn-secondary mt-3 inline-flex px-4 py-2">
          افتح المكتبة
        </Link>
      </section>

      <section className="mt-5 rounded-card border border-line bg-white p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Sparkles size={16} className="text-sky-700" aria-hidden="true" />
          ملخص جاهز
        </h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          سريع، بسيط، أو مفصل — من ملف من ملفاتك، أو ملخص عام لو لسه مرفعتش المادة.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/student/summaries/new" className="btn-student px-4 py-2">
            اعمل ملخص
          </Link>
          <Link href="/student/summaries" className="btn-secondary px-4 py-2">
            ملخصاتي
          </Link>
        </div>
      </section>

      <section className="mt-5 rounded-card border border-sky-200/70 bg-sky-50/60 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-sky-900">
          <Upload size={16} aria-hidden="true" />
          ملف جديد
        </h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          حد 15 ميجابايت للملف، وحتى {toArabicDigits(plan.limits.pdfPagesPerFile)} صفحة للملف الواحد على{" "}
          {plan.label}.
        </p>
        <p className="mt-1 text-xs font-semibold text-sky-900">
          {plan.limits.filesLifetime
            ? `ملفاتك: ${toArabicDigits(monthFiles ?? 0)} من ${toArabicDigits(plan.limits.filesPerMonth)} (الباقة المجانية بتفتح ${toArabicDigits(plan.limits.filesPerMonth)} ملفات مرة واحدة، مش كل شهر).`
            : `ملفاتك الشهر ده: ${toArabicDigits(monthFiles ?? 0)} من ${toArabicDigits(plan.limits.filesPerMonth)}.`}
        </p>
        <div className="mt-3">
          <MaterialUpload pageCap={plan.limits.pdfPagesPerFile} planLabel={plan.label} />
        </div>
      </section>

      <section className="mt-4 rounded-card border border-line bg-white">
        <h2 className="border-b border-line px-5 py-4 text-base font-bold text-ink">ملفاتك</h2>
        {materials.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted">لسه مفيش ملفات. ابدأ بملف واحد.</p>
        ) : (
          <ul className="divide-y divide-line">
            {materials.map((row) => {
              const state = STATE_LABELS[String(row.text_state)] ?? STATE_LABELS.pending!;
              const hasSummary = Boolean(row.summary);
              return (
                <li key={String(row.id)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-ink">
                      <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
                      <span className="truncate">{row.file_name}</span>
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {toArabicDigits(row.page_count ?? 0)} صفحة ·{" "}
                      {formatDateTimeAr(row.created_at ?? new Date())}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={state.className}>{state.label}</span>
                    {row.text_state === "ok" ? (
                      <Link href={`/student/material/${row.id}`} className="btn-secondary px-3 py-1.5">
                        {hasSummary ? "افتح الملخص" : "اعمل ملخص"}
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
