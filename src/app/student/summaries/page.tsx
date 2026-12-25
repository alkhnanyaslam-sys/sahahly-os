import type { Metadata } from "next";
import Link from "next/link";
import DemoIcon from "@/components/student/DemoIcon";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { countSentence, formatDateTimeAr } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { BookOpenCheck } from "lucide-react";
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
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader icon={BookOpenCheck} demoIcon="doc" tone="violet" title="ملخصاتي"
        description="ملخصاتك المحفوظة، واعمل ملخص جديد من أي درس." className="mt-5"
        actions={
          <Link href="/student/summaries/new" className="btn sm teal" style={{ textDecoration: "none" }}>
            <DemoIcon name="plus" /> ملخص جديد
          </Link>
        } />
      {rows.length ? (
        <div className="grid g2">
          {rows.map((row) => {
            const dir = bidi(row.topic || row.subject);
            return (
              <section className="card" key={row.id}>
                <div style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span className="pill blue">{row.subject}</span>
                  <span className="small muted">{formatDateTimeAr(row.created_at ?? new Date())}</span>
                </div>
                <h3 style={{ margin: ".6rem 0 .3rem" }} dir={dir.dir} className={dir.align}>
                  {row.topic || row.subject}
                </h3>
                <p className="card-sub">
                  ملخص {kindLabel(row.kind)} · {row.source_kind === "material" ? "من ملف" : "عام من غير ملف"}
                </p>
                <div style={{ display: "flex", gap: ".5rem", marginTop: ".9rem", flexWrap: "wrap" }}>
                  <Link href={`/student/summaries/${row.id}`} className="btn sm" style={{ textDecoration: "none" }}>
                    افتح الملخص
                  </Link>
                  <Link href={`/student/summaries/${row.id}#print`} className="ghost-btn" style={{ textDecoration: "none" }}>
                    <DemoIcon name="download" /> تنزيل
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="card">
          <div className="empty">
            <span className="eic" aria-hidden="true"><DemoIcon name="doc" /></span>
            لسه معملتش ملخصات. اضغط «ملخص جديد» وابدأ.
          </div>
        </section>
      )}

      <section className="card mt">
        <h3>أنواع الملخصات</h3>
        <div className="grid g3" style={{ marginTop: ".8rem" }}>
          {STUDENT_SUMMARY_KINDS.map((id) => {
            const spec = SUMMARY_KINDS[id];
            return (
              <div key={id} className="card" style={{ boxShadow: "none" }}>
                <b>{spec.label}</b>
                <p className="card-sub">{spec.hint}</p>
                <p className="tiny muted">{spec.target}</p>
              </div>
            );
          })}
        </div>
        <Link href="/student/summaries/new" className="btn block" style={{ marginTop: "1rem", textDecoration: "none" }}>
          اختار المادة والنوع
        </Link>
      </section>

      <p className="small muted" style={{ marginTop: "1rem", textAlign: "center" }}>
        {countSentence(rows.length, {
          none: "لسه مفيش ملخصات محفوظة.",
          one: "ملخص واحد محفوظ. تقدر تفتحه وتطبعه.",
          two: "ملخصين محفوظين. تقدر تفتح أي واحد وتطبعه.",
          few: "{n} ملخصات محفوظة. تقدر تفتح أي واحد وتطبعه.",
          many: "{n} ملخصًا محفوظًا. تقدر تفتح أي واحد وتطبعه.",
        })}
      </p>
    </PageShell>
  );
}
