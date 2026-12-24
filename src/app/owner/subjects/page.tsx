import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { tableOf } from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import {EmptyState, Field, FilterForm, PageHead, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { SubjectsPanel, type SubjectPanelRow } from "@/components/owner/SubjectsPanel";

export const metadata: Metadata = { title: "المواد والصفوف" };
export const dynamic = "force-dynamic";

interface SubjectRow {
  id: string;
  name: string;
  language: string | null;
  is_active: boolean | null;
  sort_order: number | null;
  legacy: boolean | null;
}

function escapeIlike(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`);
}

export default async function OwnerSubjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminScope("subjects.manage");
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 120);
  const active = typeof params.active === "string" ? params.active : "";
  const admin = createAdminClient();

  let subjectsQuery = tableOf(admin, "subjects").select(
    "id, name, language, is_active, sort_order, legacy"
  );
  if (q) subjectsQuery = subjectsQuery.ilike("name", `%${escapeIlike(q)}%`);
  if (active === "1") subjectsQuery = subjectsQuery.eq("is_active", true);
  if (active === "0") subjectsQuery = subjectsQuery.eq("is_active", false);

  const [subjects, subjectsCache, systems, stages, grades, tracks, subjectGrades] =
    await Promise.all([
      subjectsQuery
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
        .limit(500)
        .abortSignal(ownerTimeout(10000)),
      tableOf(admin, "bank_subjects_cache")
        .select("subject, count")
        .limit(200)
        .abortSignal(ownerTimeout()),
      tableOf(admin, "education_systems")
        .select("id, country, name, is_active, sort_order")
        .order("sort_order")
        .limit(50)
        .abortSignal(ownerTimeout()),
      tableOf(admin, "education_stages")
        .select("id, system_id, name, sort_order")
        .order("sort_order")
        .limit(100)
        .abortSignal(ownerTimeout()),
      tableOf(admin, "education_grades")
        .select("id, stage_id, name, sort_order, has_tracks")
        .order("sort_order")
        .limit(200)
        .abortSignal(ownerTimeout()),
      tableOf(admin, "education_tracks")
        .select("id, grade_id, name, sort_order")
        .order("sort_order")
        .limit(200)
        .abortSignal(ownerTimeout()),
      tableOf(admin, "subject_grades")
        .select("subject_id, grade_id, track_id")
        .limit(2000)
        .abortSignal(ownerTimeout(10000)),
    ]);

  const subjectRows = (Array.isArray(subjects.data) ? subjects.data : []) as SubjectRow[];
  const countBySubject = new Map<string, number>();
  if (!subjectsCache.error && Array.isArray(subjectsCache.data)) {
    for (const row of subjectsCache.data as { subject: string; count: number }[])
      countBySubject.set(row.subject, Number(row.count));
  }

  const gradeName = new Map<string, string>();
  const stageName = new Map<string, string>();
  const trackName = new Map<string, string>();
  if (Array.isArray(stages.data))
    for (const row of stages.data as { id: string; name: string }[]) stageName.set(row.id, row.name);
  if (Array.isArray(grades.data))
    for (const row of grades.data as { id: string; name: string; stage_id: string }[])
      gradeName.set(row.id, `${stageName.get(row.stage_id) ?? ""} — ${row.name}`.trim());
  if (Array.isArray(tracks.data))
    for (const row of tracks.data as { id: string; name: string }[]) trackName.set(row.id, row.name);

  const labelsBySubject = new Map<string, string[]>();
  if (Array.isArray(subjectGrades.data)) {
    for (const row of subjectGrades.data as {
      subject_id: string;
      grade_id: string;
      track_id: string | null;
    }[]) {
      const label =
        (gradeName.get(row.grade_id) ?? "صف غير معروف") +
        (row.track_id ? ` (${trackName.get(row.track_id) ?? "شعبة"})` : "");
      const list = labelsBySubject.get(row.subject_id) ?? [];
      if (!list.includes(label)) list.push(label);
      labelsBySubject.set(row.subject_id, list);
    }
  }

  const panelRows: SubjectPanelRow[] = subjectRows.map((row) => ({
    id: row.id,
    name: row.name,
    language: row.language ?? "ar",
    is_active: row.is_active === true,
    sort_order: row.sort_order,
    legacy: row.legacy,
    questionCount: countBySubject.get(row.name) ?? null,
    gradeLabels: labelsBySubject.get(row.id) ?? [],
  }));

  const activeCount = panelRows.filter((row) => row.is_active).length;
  const systemRows = Array.isArray(systems.data) ? systems.data : [];
  const stageRows = Array.isArray(stages.data) ? stages.data : [];
  const gradeRows = Array.isArray(grades.data) ? grades.data : [];
  const trackRows = Array.isArray(tracks.data) ? tracks.data : [];

  return (
    <><SectionTabs active="/owner/subjects" items={[{ href: "/owner/curriculum", label: "المناهج والأنظمة" }, { href: "/owner/subjects", label: "المواد والصفوف" }]} />
    <div className="space-y-5">
      <PageHead
        title="المواد والصفوف"
        description="تفعيل المواد وترتيبها وتسميتها، مع عدد أسئلة كل مادة من الكاش، وشجرة الأنظمة والمراحل والصفوف والشعب وربطها بالمواد (قراءة)."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="مواد معروضة" value={panelRows.length} detail="حسب الفلاتر الحالية" />
        <Stat label="مفعّلة منها" value={activeCount} detail="is_active = true" />
        <Stat label="مراحل" value={stageRows.length} detail="education_stages" />
        <Stat label="صفوف وشعب" value={`${formatNumber(gradeRows.length)} / ${formatNumber(trackRows.length)}`} detail="education_grades / tracks" />
      </div>

      <FilterForm action="/owner/subjects">
        <Field label="بحث في اسم المادة">
          <input className="input" name="q" defaultValue={q} />
        </Field>
        <Field label="التفعيل">
          <select className="input" name="active" defaultValue={active}>
            <option value="">الكل</option>
            <option value="1">مفعّلة فقط</option>
            <option value="0">موقوفة فقط</option>
          </select>
        </Field>
      </FilterForm>

      <p className="alert-info">
        عدد الأسئلة من bank_subjects_cache (القابلة للتصحيح) وليس إجمالي البنك الخام.
        إعادة تسمية مادة لا تنقل أسئلتها المرتبطة بالاسم نصيًا — ستُحذَّر قبل الحفظ.
      </p>

      {subjects.error ? (
        <p role="alert" className="alert-error">تعذّرت قراءة المواد. أعد التحميل.</p>
      ) : panelRows.length === 0 ? (
        <EmptyState title="لا مواد مطابقة" description="غيّر فلاتر البحث." />
      ) : (
        <SubjectsPanel subjects={panelRows} />
      )}

      <section className="card space-y-4 p-5" aria-label="شجرة التعليم">
        <h2 className="font-extrabold text-ink">الأنظمة والمراحل والصفوف والشعب</h2>
        {systemRows.length === 0 ? (
          <p className="text-sm text-ink-muted">لا أنظمة تعليم مقروءة.</p>
        ) : (
          (systemRows as { id: string; country: string; name: string; is_active: boolean }[]).map(
            (system) => (
              <div key={system.id} className="space-y-2">
                <p className="font-bold text-ink">
                  {system.country} — {system.name}{" "}
                  <Tone tone={system.is_active ? "success" : "quiet"}>
                    {system.is_active ? "نشط" : "موقوف"}
                  </Tone>
                </p>
                {(stageRows as { id: string; system_id: string; name: string }[])
                  .filter((stage) => stage.system_id === system.id)
                  .map((stage) => (
                    <div key={stage.id} className="rounded-lg border border-line p-3">
                      <p className="font-bold text-ink">{stage.name}</p>
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {(gradeRows as { id: string; stage_id: string; name: string; has_tracks: boolean }[])
                          .filter((grade) => grade.stage_id === stage.id)
                          .map((grade) => {
                            const gradeTracks = (
                              trackRows as { id: string; grade_id: string; name: string }[]
                            ).filter((track) => track.grade_id === grade.id);
                            return (
                              <li key={grade.id}>
                                <Tone tone="brand">
                                  {grade.name}
                                  {gradeTracks.length > 0
                                    ? `: ${gradeTracks.map((track) => track.name).join(" / ")}`
                                    : ""}
                                </Tone>
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  ))}
              </div>
            )
          )
        )}
      </section>
    </div></>
  );
}
