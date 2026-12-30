import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import { countTable, isUuid, LANGUAGE_LABELS, table, type PlatformStudentRow } from "@/lib/owner-people";
import { STUDENT_PLAN_LABELS, normalizeStudentPlan } from "@/lib/plan-limits";
import { Stat, Tone } from "@/components/owner/ui";
import { OwnerHead } from "../../_demo";
import { AdminNoteForm, StudentEditForm } from "@/components/owner/people/actions";
import { StudyProfileForm, type StudyOption } from "./study-profile-form";
import { formatDateAr, formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "تفاصيل طالب" };
export const dynamic = "force-dynamic";

const QUIZ_STATUS: Record<string, string> = {
  generating: "بيتولد",
  ready: "جاهز",
  in_progress: "جارٍ",
  submitted: "تم التسليم",
  expired: "انتهى",
  failed: "فشل",
};

export default async function OwnerStudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminScope("users.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const profileQuery = await table("student_profiles")
    .select("user_id, full_name, age, study_language, whatsapp, country, system_id, stage_id, grade_id, track_id, plan, created_at")
    .eq("user_id", id)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  // لو أعمدة الملف الدراسي مش مطبّقة بعد (قبل 007/057) نعرض الطالب
  // بالبيانات الأساسية بدل 404 مضلل.
  const profileData =
    profileQuery.data ??
    (profileQuery.error
      ? (
          await table("student_profiles")
            .select("user_id, full_name, age, study_language, whatsapp, country, plan, created_at")
            .eq("user_id", id)
            .abortSignal(ownerTimeout())
            .maybeSingle()
        ).data
      : null);
  if (!profileData) notFound();
  const profile = profileData as PlatformStudentRow & { system_id: string | null };
  const plan = normalizeStudentPlan(profile.plan);

  let email: string | null = null;
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(id);
    email = data.user?.email ?? null;
  } catch {
    email = null;
  }

  const [quizzesRes, mistakes, notesRes, centerLinkRes] = await Promise.all([
    table("quiz_sessions")
      .select("id, subject, score, status, num_questions, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(30)
      .abortSignal(ownerTimeout()),
    countTable("student_mistakes", (q) => q.eq("user_id", id)),
    table("admin_audit_log")
      .select("id, action, details, created_at")
      .eq("entity_id", id)
      .order("created_at", { ascending: false })
      .limit(10)
      .abortSignal(ownerTimeout()),
    table("students")
      .select("id, name, teacher_id, is_active")
      .eq("portal_user_id", id)
      .limit(1)
      .abortSignal(ownerTimeout())
      .maybeSingle(),
  ]);

  // خيارات الملف الدراسي + السنة/الترم (055/057) بحالة صادقة عند غيابها.
  const [systemsRes, stagesRes, gradesRes, tracksRes, yearsRes, yearTermRes] = await Promise.all([
    table("education_systems").select("id, name").eq("is_active", true).order("sort_order").abortSignal(ownerTimeout()),
    table("education_stages").select("id, name, system_id").order("sort_order").abortSignal(ownerTimeout()),
    table("education_grades").select("id, name, stage_id").order("sort_order").abortSignal(ownerTimeout()),
    table("education_tracks").select("id, name, grade_id").order("sort_order").abortSignal(ownerTimeout()),
    table("academic_years").select("id, code").order("code", { ascending: false }).abortSignal(ownerTimeout()),
    table("student_profiles").select("academic_year_id, current_term, second_language").eq("user_id", id).abortSignal(ownerTimeout()).maybeSingle(),
  ]);
  const toOptions = (rows: unknown, parentKey?: string): StudyOption[] =>
    ((rows ?? []) as Record<string, string | null>[])
      .filter((row) => row.id && (row.name ?? row.code))
      .map((row) => ({
        id: row.id as string,
        name: (row.name ?? row.code) as string,
        parentId: parentKey ? row[parentKey] : null,
      }));
  const systemOptions = toOptions(systemsRes.data);
  const stageOptions = toOptions(stagesRes.data, "system_id");
  const gradeOptions = toOptions(gradesRes.data, "stage_id");
  const trackOptions = toOptions(tracksRes.data, "grade_id");
  const yearOptions = toOptions(yearsRes.data);
  const yearTermAvailable = !yearTermRes.error && !yearsRes.error;
  const yearTerm = (yearTermRes.data ?? null) as {
    academic_year_id: string | null;
    current_term: "term1" | "term2" | "full_year" | null;
    second_language: "fr" | "de" | "it" | "es" | "zh" | null;
  } | null;
  const nameOf = (options: StudyOption[], optionId: string | null) =>
    optionId ? (options.find((row) => row.id === optionId)?.name ?? "—") : null;
  const studyPath = [
    nameOf(systemOptions, profile.system_id),
    nameOf(stageOptions, profile.stage_id),
    nameOf(gradeOptions, profile.grade_id),
    nameOf(trackOptions, profile.track_id),
  ].filter(Boolean).join(" / ");

  const quizzes = (quizzesRes.data ?? []) as {
    id: string; subject: string | null; score: number | null; status: string; num_questions: number | null; created_at: string;
  }[];
  const submitted = quizzes.filter((q) => q.status === "submitted" && q.score !== null && q.num_questions);
  const average = submitted.length
    ? Math.round(
        (submitted.reduce((s, q) => s + (Number(q.score) / Number(q.num_questions)) * 100, 0) / submitted.length) * 10
      ) / 10
    : null;
  const notes = (notesRes.data ?? []) as { id: string; action: string; details: { note?: string } | null; created_at: string }[];
  const centerLink = centerLinkRes.data as { id: string; name: string; teacher_id: string; is_active: boolean } | null;

  return (
    <main className="space-y-4">
      <Link href="/owner/students" className="nz-x-ghost">
        <DemoIcon name="arrow" className="h-4 w-4" /> رجوع للطلاب
      </Link>
      <OwnerHead back={false} title={profile.full_name} sub={`طالب منصة · سجّل ${formatDateAr(profile.created_at)}`}extra={<>
        <Tone tone={plan === "free" ? "quiet" : "brand"}>{STUDENT_PLAN_LABELS[plan]}</Tone>
      </>} />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="كويزات (آخر 30)" value={quizzes.length} detail={`${formatNumber(submitted.length)} مسلّمة`} />
        <Stat label="متوسط النتيجة" value={average === null ? "—" : `${formatNumber(average)}%`} detail="من الكويزات المسلّمة المعروضة" />
        <Stat label="أخطاء مسجلة" value={mistakes} detail="student_mistakes" />
        <Stat label="العمر" value={profile.age ?? "—"} detail={profile.country ?? undefined} />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className="nz-x-card nz-x-mb">
          <h2 className="text-lg font-extrabold nz-x-ink">بيانات الحساب والباقة</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="nz-x-muted">البريد</dt><dd dir="ltr" className="text-left font-bold">{email ?? "غير متاح"}</dd></div>
            <div><dt className="nz-x-muted">واتساب</dt><dd dir="ltr" className="text-left font-bold tabular-nums">{profile.whatsapp ?? "—"}</dd></div>
            <div><dt className="nz-x-muted">النظام / المرحلة / الصف / الشعبة</dt><dd className="font-bold">{studyPath || "غير محدد بعد"}</dd></div>
            <div><dt className="nz-x-muted">لغة الدراسة</dt><dd className="font-bold">{LANGUAGE_LABELS[profile.study_language ?? ""] ?? profile.study_language ?? "—"}</dd></div>
          </dl>
          {centerLink ? (
            <p className="nz-x-alert info text-sm">
              الحساب مربوط أيضًا بطالب سنتر ({centerLink.name}) عند{" "}
              <Link href={`/owner/teachers/${centerLink.teacher_id}`} className="font-bold underline">مدرسه</Link>.
            </p>
          ) : null}
          <StudentEditForm
            userId={profile.user_id}
            fullName={profile.full_name}
            whatsapp={profile.whatsapp}
            age={profile.age}
            country={profile.country}
            studyLanguage={profile.study_language}
            plan={plan}
          />
          <StudyProfileForm
            userId={profile.user_id}
            current={{
              systemId: profile.system_id,
              stageId: profile.stage_id,
              gradeId: profile.grade_id,
              trackId: profile.track_id,
              academicYearId: yearTerm?.academic_year_id ?? null,
              currentTerm: yearTerm?.current_term ?? null,
              secondLanguage: yearTerm?.second_language ?? null,
            }}
            systems={systemOptions}
            stages={stageOptions}
            grades={gradeOptions}
            tracks={trackOptions}
            academicYears={yearOptions}
            yearTermAvailable={yearTermAvailable}
          />
          <p className="text-xs leading-5 nz-x-muted">
            تغيير الباقة هنا بيكتب student_profiles.plan مباشرة — وهو العمود اللي حدود الطالب بتتقرا منه فعليًا،
            بخلاف استحقاقات طلاب السناتر في account_entitlements.
          </p>
        </article>

        <article className="nz-x-card nz-x-mb">
          <h2 className="text-lg font-extrabold nz-x-ink">ملاحظات إدارية</h2>
          <AdminNoteForm url={`/api/owner/students/${profile.user_id}`} entityLabel="الطالب" />
          {notes.length ? (
            <ul className="space-y-2 text-sm">
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg nz-x-bg-muted p-3">
                  <span className="font-bold nz-x-ink">{n.details?.note ?? n.action}</span>
                  <span className="block text-xs nz-x-muted">{n.action} · {formatDateAr(n.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm nz-x-muted">مفيش ملاحظات أو إجراءات مسجلة على الحساب ده لسه.</p>
          )}
        </article>
      </section>

      <article className="nz-x-card nz-x-mb">
        <h2 className="mb-3 text-lg font-extrabold nz-x-ink">أحدث الكويزات ونتائجها</h2>
        {quizzes.length ? (
          <div className="nz-x-table-wrap">
            <table className="nz-x-table">
              <thead><tr><th>المادة</th><th>الحالة</th><th>الأسئلة</th><th>النتيجة</th><th>التاريخ</th></tr></thead>
              <tbody>
                {quizzes.map((q) => (
                  <tr key={q.id}>
                    <td className="font-bold nz-x-ink">{q.subject ?? "—"}</td>
                    <td><Tone tone={q.status === "submitted" ? "success" : q.status === "failed" ? "danger" : "quiet"}>{QUIZ_STATUS[q.status] ?? q.status}</Tone></td>
                    <td className="tabular-nums">{q.num_questions ?? "—"}</td>
                    <td className="tabular-nums">
                      {q.score !== null && q.num_questions
                        ? `${formatNumber(Number(q.score))} / ${formatNumber(q.num_questions)} (${formatNumber(Math.round((Number(q.score) / q.num_questions) * 100))}%)`
                        : "—"}
                    </td>
                    <td className="tabular-nums">{formatDateAr(q.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm nz-x-muted">الطالب لسه ما عملش أي كويز.</p>
        )}
      </article>
    </main>
  );
}
