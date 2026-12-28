import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateTimeAr, toArabicDigits } from "@/lib/utils";
import MaterialUpload from "@/components/students/MaterialUpload";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { studentPlanFor } from "@/lib/student-plan";
import { personalizationFor } from "@/lib/student-personalization";
import { MissingSubjectCard, SubjectCard, SubjectMapNote } from "@/components/student/DemoBodies";
import { TiltWrap } from "@/components/magic/VisualPhase3";

export const metadata: Metadata = { title: "موادي" };
export const dynamic = "force-dynamic";

const STATE_LABELS: Record<string, { label: string; className: string }> = {
  pending: { label: "بيتقرا", className: "badge-teal" },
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
  const personalization = await personalizationFor(student.userId).catch(() => null);
  const subjects = personalization?.subjects.map((s) => s.name) ?? [];

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="book"
          title="موادي"
          description={`كل مواد${personalization?.gradeName ? ` ${personalization.gradeName}` : ""}${personalization?.trackName ? ` — ${personalization.trackName}` : ""} مفتوحة تلقائيًا، من غير اختيار ولا تفعيل إضافي. اضغط أي مادة عشان تشوف دروسها.`}
          className="mt-5"
        />


      {subjects.length ? (
        <div className="grid g3">
          {subjects.map((name) => (
            <TiltWrap key={name}>
              <SubjectCard name={name} href="/student/lessons" />
            </TiltWrap>
          ))}
        </div>
      ) : null}
      <SubjectMapNote gradeName={personalization?.gradeName} trackName={personalization?.trackName} />
      <MissingSubjectCard />

      <section className="card mt">
        <h3>ملخص جاهز</h3>
        <p className="card-sub">
          سريع، بسيط، أو مفصل — من ملف من ملفاتك، أو ملخص عام لو لسه مرفعتش المادة.
        </p>
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginTop: ".8rem" }}>
          <Link href="/student/summaries/new" className="btn sm" style={{ textDecoration: "none" }}>
            اعمل ملخص
          </Link>
          <Link href="/student/summaries" className="btn line sm" style={{ textDecoration: "none" }}>
            ملخصاتي
          </Link>
        </div>
      </section>

      <section className="card mt">
        <h3>ملف جديد</h3>
        <p className="card-sub">
          حد 15 ميجابايت للملف، وحتى {toArabicDigits(plan.limits.pdfPagesPerFile)} صفحة للملف الواحد على{" "}
          {plan.label}.
        </p>
        <p className="small" style={{ marginTop: ".35rem", fontWeight: 600 }}>
          {plan.limits.filesLifetime
            ? `ملفاتك: ${toArabicDigits(monthFiles ?? 0)} من ${toArabicDigits(plan.limits.filesPerMonth)} (الباقة المجانية بتفتح ${toArabicDigits(plan.limits.filesPerMonth)} ملفات مرة واحدة، مش كل شهر).`
            : `ملفاتك الشهر ده: ${toArabicDigits(monthFiles ?? 0)} من ${toArabicDigits(plan.limits.filesPerMonth)}.`}
        </p>
        <div style={{ marginTop: ".8rem" }}>
          <MaterialUpload pageCap={plan.limits.pdfPagesPerFile} planLabel={plan.label} />
        </div>
      </section>

      <section className="card mt" aria-label="ملفاتك">
        <h3>ملفاتك</h3>
        {materials.length === 0 ? (
          <div className="empty">
            <b>لسه مفيش ملفات</b>
            <p className="small">ابدأ بملف واحد، وهنقراه ونجهّز لك منه ملخص وكويزات.</p>
          </div>
        ) : (
          <div className="rows">
            {materials.map((row) => {
              const state = STATE_LABELS[String(row.text_state)] ?? STATE_LABELS.pending!;
              const hasSummary = Boolean(row.summary);
              return (
                <div className="row-item" key={String(row.id)}>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ wordBreak: "break-all" }}>{row.file_name}</b>
                    <span className="sub">
                      {toArabicDigits(row.page_count ?? 0)} صفحة · {formatDateTimeAr(row.created_at ?? new Date())}
                    </span>
                  </div>
                  <span className="end" style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
                    <span className={state.className}>{state.label}</span>
                    {row.text_state === "ok" ? (
                      <Link href={`/student/material/${row.id}`} className="mini-btn" style={{ textDecoration: "none" }}>
                        {hasSummary ? "افتح الملخص" : "اعمل ملخص"}
                      </Link>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </PageShell>
  );
}
