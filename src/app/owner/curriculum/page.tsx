import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { tableOf } from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
import {EmptyState, SectionTabs } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
export const metadata: Metadata = { title: "المناهج والأنظمة" };
export const dynamic = "force-dynamic";
export default async function OwnerCurriculumPage() {
  await requireAdminScope("subjects.manage");
  const admin = createAdminClient();
  const [curricula, years, systems] = await Promise.all([
    tableOf(admin, "curricula").select("id,name,status,version,source_note,source_url,created_at").order("created_at",{ascending:false}).limit(200).abortSignal(ownerTimeout(10000)),
    tableOf(admin, "academic_years").select("id,code,is_current,status").order("code").limit(20).abortSignal(ownerTimeout()),
    tableOf(admin, "education_systems").select("id,country,name,is_active").order("sort_order").limit(20).abortSignal(ownerTimeout()),
  ]);
  const rows = (curricula.data ?? []) as Array<Record<string,string>>;
  return (<div className="space-y-6"><SectionTabs active="/owner/curriculum" items={[{ href: "/owner/curriculum", label: "المناهج والأنظمة" }, { href: "/owner/subjects", label: "المواد والصفوف" }]} />
    <OwnerHead title="المناهج والأنظمة" sub="أولى وتانية وتالتة — عام وبكالوريا — من غير خلط مناهج، وغير المؤكد يفضل مسودة." />
    <section className="nz-x-card nz-x-mb"><h3>الأنظمة</h3>
      <ul className="mt-3 space-y-1 text-sm">{((systems.data??[]) as Array<Record<string,string>>).map(s=><li key={s.id}>{s.country} — {s.name}</li>)}</ul>
      <h3 style={{ marginTop: "1.2rem" }}>الأعوام الدراسية</h3>
      <ul className="mt-3 space-y-1 text-sm">{((years.data??[]) as Array<Record<string,unknown>>).map(y=><li key={String(y.id)}>{String(y.code)} — {String(y.status)}{y.is_current?" (الحالي)":""}</li>)}</ul>
    </section>
    {curricula.error ? <EmptyState title="ترحيل المناهج لم يُطبق بعد" description="طبّق migration 055 عند هدوء قاعدة البيانات، ثم حدّث الصفحة. لا بيانات وهمية معروضة." /> :
    rows.length===0 ? <EmptyState title="لا مناهج مزروعة بعد" description="الهيكل جاهز؛ ازرع منهجًا من API المالك بحالة مسودة ثم انشره بعد الاعتماد الرسمي." /> :
    <section className="nz-x-card nz-x-mb" style={{ overflowX: "auto" }}><table className="table-clean w-full text-sm"><thead><tr><th>المنهج</th><th>الحالة</th><th>الإصدار</th><th>المصدر</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.status==="published"?"منشور":r.status==="draft"?"مسودة":"مؤرشف"}</td><td>{r.version}</td><td>{r.source_url?<a className="link-quiet" href={r.source_url} target="_blank" rel="noreferrer">مصدر رسمي</a>:(r.source_note??"—")}</td></tr>)}</tbody></table></section>}
  </div>);
}
