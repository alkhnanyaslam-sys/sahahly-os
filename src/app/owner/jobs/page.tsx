import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { anyTable, statusTone } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import {EmptyState, Stat, Tone, OWNER_TABS, SectionTabs } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import { CleanupDryRun } from "./jobs-client";

export const metadata: Metadata = { title: "المهام" };
export const dynamic = "force-dynamic";

const JOB_STATUSES = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "NEEDS_REVIEW"] as const;
const FILE_STATUSES = [
  "DISCOVERED",
  "QUEUED",
  "PROCESSING",
  "EXTRACTING",
  "SOLVING",
  "VALIDATING",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "FAILED",
  "NEEDS_REVIEW",
] as const;

const STAGE_LABELS: Record<string, string> = {
  scan: "مسح",
  extract: "استخراج",
  solve: "حل",
  validate: "تحقق",
  publish: "نشر",
};

/** جدولة Vercel Cron كما هي في vercel.json (بتوقيت UTC). */
const CRONS = [
  { path: "/api/cron/backup", schedule: "يوميًا 01:30 UTC", label: "النسخة الاحتياطية اليومية + صيانة الملفات" },
  { path: "/api/cron/counts?step=printable", schedule: "يوميًا 03:30 UTC", label: "تحديث عدّادات القابل للخدمة" },
  { path: "/api/cron/counts?step=summaries", schedule: "يوميًا 03:42 UTC", label: "تحديث ملخصات المواد والوزارة" },
  { path: "/api/cron/counts?step=chapters", schedule: "يوميًا 03:48 UTC", label: "تحديث كاش فصول البنك" },
  { path: "/api/contest/process", schedule: "يوميًا 03:17 UTC", label: "معالجة المسابقات" },
  { path: "/api/cron/ingestion", schedule: "يوميًا 04:00 UTC", label: "استيراد الأسئلة من Drive" },
] as const;

function progressText(progress: unknown): string {
  if (!progress || typeof progress !== "object") return "—";
  const entries = Object.entries(progress as Record<string, unknown>)
    .filter(([, value]) => typeof value === "number" || typeof value === "string" || typeof value === "boolean")
    .slice(0, 6);
  if (entries.length === 0) return "—";
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(" · ");
}

export default async function OwnerJobsPage() {
  await requireAdminScope("jobs.view");
  const admin = createAdminClient();

  const [settings, recentJobs, problemFiles, aiLog, bankCache, ministryCache, studentSummaries, teacherSummaries] =
    await Promise.all([
      anyTable(admin, "ingestion_settings")
        .select("enabled, paused, interval_minutes, last_scan_at, next_scan_at, updated_at")
        .eq("id", 1)
        .abortSignal(ownerTimeout())
        .maybeSingle(),
      anyTable(admin, "ingestion_jobs")
        .select("id, file_id, stage, status, attempts, progress, error, started_at, finished_at, created_at, updated_at")
        .order("created_at", { ascending: false })
        .limit(25)
        .abortSignal(ownerTimeout(8000)),
      anyTable(admin, "ingestion_files")
        .select("id, name, status, rights_status, questions_extracted, questions_published, questions_held, attempts, last_error, updated_at")
        .in("status", ["FAILED", "NEEDS_REVIEW", "PARTIALLY_COMPLETED"])
        .order("updated_at", { ascending: false })
        .limit(15)
        .abortSignal(ownerTimeout(8000)),
      anyTable(admin, "ai_provider_log")
        .select("feature, provider, model, outcome, created_at")
        .order("created_at", { ascending: false })
        .limit(300)
        .abortSignal(ownerTimeout(8000)),
      anyTable(admin, "bank_subjects_cache").select("subject, count, computed_at").limit(200).abortSignal(ownerTimeout()),
      anyTable(admin, "ministry_counts_cache").select("subject, count, computed_at").limit(200).abortSignal(ownerTimeout()),
      admin
        .from("student_summaries")
        .select("id, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .limit(1)
        .abortSignal(ownerTimeout()),
      admin
        .from("teacher_summaries")
        .select("id, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .limit(1)
        .abortSignal(ownerTimeout()),
    ]);

  const [jobCounts, fileCounts] = await Promise.all([
    Promise.all(
      JOB_STATUSES.map(async (status) => {
        const { count, error } = await anyTable(admin, "ingestion_jobs")
          .select("id", { count: "exact", head: true })
          .eq("status", status)
          .abortSignal(ownerTimeout());
        return { status, count: error ? null : (count ?? 0) };
      })
    ),
    Promise.all(
      FILE_STATUSES.map(async (status) => {
        const { count, error } = await anyTable(admin, "ingestion_files")
          .select("id", { count: "exact", head: true })
          .eq("status", status)
          .abortSignal(ownerTimeout());
        return { status, count: error ? null : (count ?? 0) };
      })
    ),
  ]);

  const ingestionUnavailable = Boolean(settings.error && recentJobs.error);
  const jobs = (recentJobs.data ?? []) as Record<string, unknown>[];
  const files = (problemFiles.data ?? []) as Record<string, unknown>[];
  const ingestionSettings = settings.data as Record<string, unknown> | null;

  const aiRows = (aiLog.data ?? []) as Record<string, unknown>[];
  const aiByOutcome = new Map<string, number>();
  const aiByProvider = new Map<string, { ok: number; failed: number }>();
  for (const row of aiRows) {
    const outcome = String(row.outcome ?? "—");
    aiByOutcome.set(outcome, (aiByOutcome.get(outcome) ?? 0) + 1);
    const provider = String(row.provider ?? "غير معروف");
    const entry = aiByProvider.get(provider) ?? { ok: 0, failed: 0 };
    if (outcome === "ok") entry.ok += 1;
    else entry.failed += 1;
    aiByProvider.set(provider, entry);
  }
  const aiFailures = aiRows.filter((row) => String(row.outcome) !== "ok").slice(0, 15);

  const cacheInfo = (result: { data: unknown; error: unknown }) => {
    const rows = (result.data ?? []) as Record<string, unknown>[];
    const latest = rows
      .map((row) => String(row.computed_at ?? ""))
      .filter(Boolean)
      .sort()
      .at(-1);
    return {
      error: Boolean(result.error),
      subjects: rows.length,
      total: rows.reduce((sum, row) => sum + Number(row.count ?? 0), 0),
      latest: latest ?? null,
    };
  };
  const bank = cacheInfo(bankCache);
  const ministry = cacheInfo(ministryCache);

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/jobs" items={[...OWNER_TABS.system]} />
      <OwnerHead
        title="المهام والعمليات"
        sub="تشغيل وإعادة محاولة المهام المجدولة ومتابعة حالتها."
      extra={<>
        <Link className="nz-x-btn sm" href="/owner/ingestion">صفحة الاستيراد والإجراءات</Link>
      </>} />

      <section className="nz-x-card nz-x-mb" aria-label="مهام الاستيراد">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3>استيراد الأسئلة (Ingestion)</h3>
            {ingestionSettings ? (
              <p className="mt-1 text-sm nz-x-muted">
                الحالة: {ingestionSettings.enabled ? "مفعّل" : "مش مفعّل"}
                {ingestionSettings.paused ? " · متوقف مؤقتًا" : ""} · كل {formatNumber(Number(ingestionSettings.interval_minutes ?? 0))} دقيقة ·
                آخر مسح {ingestionSettings.last_scan_at ? formatDateTimeAr(String(ingestionSettings.last_scan_at)) : "—"} ·
                المسح الجاي {ingestionSettings.next_scan_at ? formatDateTimeAr(String(ingestionSettings.next_scan_at)) : "—"}
              </p>
            ) : null}
          </div>
          <Link className="nz-x-ghost" href="/owner/ingestion">فتح الإجراءات</Link>
        </div>

        {ingestionUnavailable ? (
          <div className="nz-x-alert warning" role="alert">
            جداول الاستيراد مش متاحة للقراءة دلوقتي (ممكن الـmigration لسه ما اتطبقتش أو القاعدة مشغولة). مفيش أرقام بديلة معروضة.
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {jobCounts.map(({ status, count }) => (
                <Stat key={status} label={`مهام ${status}`} value={count === null ? "—" : count} detail="ingestion_jobs" />
              ))}
            </div>
            <div className="flex flex-wrap gap-2" aria-label="ملفات الاستيراد حسب الحالة">
              {fileCounts.map(({ status, count }) => (
                <Tone key={status} tone={statusTone(status)}>
                  {status}: {count === null ? "—" : formatNumber(count)}
                </Tone>
              ))}
            </div>

            <div>
              <h3 className="font-extrabold nz-x-ink">أحدث المهام</h3>
              {jobs.length === 0 ? (
                <p className="mt-1 text-sm nz-x-muted">مفيش مهام مسجلة لسه.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="nz-x-table min-w-[820px]">
                    <thead>
                      <tr>
                        <th scope="col">المرحلة</th>
                        <th scope="col">الحالة</th>
                        <th scope="col">محاولات</th>
                        <th scope="col">التقدم الحقيقي (progress)</th>
                        <th scope="col">الخطأ</th>
                        <th scope="col">آخر تحديث</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.map((job) => (
                        <tr key={String(job.id)}>
                          <td>{STAGE_LABELS[String(job.stage)] ?? String(job.stage)}</td>
                          <td><Tone tone={statusTone(String(job.status))}>{String(job.status)}</Tone></td>
                          <td className="tabular-nums">{formatNumber(Number(job.attempts ?? 0))}</td>
                          <td className="text-xs" dir="ltr">{progressText(job.progress)}</td>
                          <td className="max-w-xs text-xs nz-x-rose">{job.error ? String(job.error) : "—"}</td>
                          <td className="whitespace-nowrap">{job.updated_at ? formatDateTimeAr(String(job.updated_at)) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h3 className="font-extrabold nz-x-ink">ملفات محتاجة انتباه (فشل/مراجعة/جزئي)</h3>
              {files.length === 0 ? (
                <p className="mt-1 text-sm nz-x-muted">مفيش ملفات في الحالات دي.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-sm">
                  {files.map((file) => (
                    <li key={String(file.id)} className="rounded-xl border nz-x-line nz-x-bg-surface p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold nz-x-ink">{String(file.name ?? "ملف")}</span>
                        <Tone tone={statusTone(String(file.status))}>{String(file.status)}</Tone>
                        <span className="text-xs nz-x-muted">الحقوق: {String(file.rights_status ?? "—")}</span>
                      </div>
                      <p className="mt-1 text-xs nz-x-muted">
                        مستخرج {formatNumber(Number(file.questions_extracted ?? 0))} · منشور {formatNumber(Number(file.questions_published ?? 0))} ·
                        محجوز {formatNumber(Number(file.questions_held ?? 0))} · محاولات {formatNumber(Number(file.attempts ?? 0))} ·
                        آخر تحديث {file.updated_at ? formatDateTimeAr(String(file.updated_at)) : "—"}
                      </p>
                      {file.last_error ? <p className="mt-1 text-xs nz-x-rose">{String(file.last_error)}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs nz-x-muted">
                مفيش زر إيقاف مهمة شغالة هنا لأن النظام مش بيدعم إيقاف مهمة فردية بأمان؛ الإيقاف المؤقت العام وإعادة المحاولة من{" "}
                <Link className="font-bold nz-x-blue-d underline" href="/owner/ingestion">صفحة الاستيراد</Link>.
              </p>
            </div>
          </>
        )}
      </section>

      <section className="nz-x-card nz-x-mb" aria-label="سجل مزودي الذكاء الاصطناعي">
        <h3>مزوّدو الذكاء الاصطناعي (ai_provider_log)</h3>
        {aiLog.error ? (
          <div className="nz-x-alert warning" role="alert">سجل مزوّدي الذكاء الاصطناعي مش متاح للقراءة دلوقتي.</div>
        ) : aiRows.length === 0 ? (
          <EmptyState title="مفيش طلبات AI مسجلة" description="السجل بيتملى مع أول طلب توليد أو تصحيح." />
        ) : (
          <>
            <p className="text-sm nz-x-muted">
              ملخص أحدث {formatNumber(aiRows.length)} طلب:{" "}
              {[...aiByOutcome.entries()].map(([outcome, count]) => `${outcome}: ${formatNumber(count)}`).join(" · ")}
            </p>
            <div className="flex flex-wrap gap-2">
              {[...aiByProvider.entries()].map(([provider, entry]) => (
                <Tone key={provider} tone={entry.failed > entry.ok ? "danger" : "quiet"}>
                  {provider}: ناجح {formatNumber(entry.ok)} · فاشل {formatNumber(entry.failed)}
                </Tone>
              ))}
            </div>
            {aiFailures.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="nz-x-table min-w-[680px]">
                  <thead>
                    <tr>
                      <th scope="col">الميزة</th>
                      <th scope="col">المزوّد / الموديل</th>
                      <th scope="col">النتيجة</th>
                      <th scope="col">الوقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aiFailures.map((row, index) => (
                      <tr key={index}>
                        <td>{String(row.feature ?? "—")}</td>
                        <td dir="ltr" className="text-left text-xs">{String(row.provider ?? "—")} / {String(row.model ?? "—")}</td>
                        <td><Tone tone="danger">{String(row.outcome ?? "—")}</Tone></td>
                        <td className="whitespace-nowrap">{row.created_at ? formatDateTimeAr(String(row.created_at)) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm nz-x-green">مفيش فشل في أحدث الطلبات المعروضة.</p>
            )}
          </>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="الكاشات والملخصات">
        <div className="nz-x-card nz-x-mb">
          <h3>كاشات أعداد البنك</h3>
          <ul className="space-y-2 text-sm nz-x-soft">
            <li>
              كاش مواد البنك: {bank.error ? "مش متاح للقراءة" : `${formatNumber(bank.subjects)} مادة · مجموع ${formatNumber(bank.total)} سؤال · آخر حساب ${bank.latest ? formatDateTimeAr(bank.latest) : "—"}`}
            </li>
            <li>
              كاش أعداد الوزارة: {ministry.error ? "مش متاح للقراءة" : `${formatNumber(ministry.subjects)} مادة · مجموع ${formatNumber(ministry.total)} سؤال · آخر حساب ${ministry.latest ? formatDateTimeAr(ministry.latest) : "—"}`}
            </li>
          </ul>
          <p className="text-xs nz-x-muted">بيتحدّثوا بمهمة counts اليومية المجدولة، ولو الكاش فاضي الكود بيرجع لمسح مباشر محدود.</p>
        </div>
        <div className="nz-x-card nz-x-mb">
          <h3>الملخصات المحفوظة</h3>
          <ul className="space-y-2 text-sm nz-x-soft">
            <li>
              ملخصات الطلاب: {studentSummaries.error ? "مش متاحة" : `${formatNumber(studentSummaries.count ?? 0)} ملخص · أحدث واحد ${studentSummaries.data?.[0]?.created_at ? formatDateTimeAr(studentSummaries.data[0].created_at) : "—"}`}
            </li>
            <li>
              ملخصات المدرسين: {teacherSummaries.error ? "مش متاحة" : `${formatNumber(teacherSummaries.count ?? 0)} ملخص · أحدث واحد ${teacherSummaries.data?.[0]?.created_at ? formatDateTimeAr(teacherSummaries.data[0].created_at) : "—"}`}
            </li>
          </ul>
          <p className="text-xs nz-x-muted">كل توليد بيتحفظ بصف مستقل؛ مفيش كاش ملخصات منفصل بتاريخ تحديث غير تاريخ إنشاء كل ملخص.</p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="nz-x-card nz-x-mb" aria-label="تنظيف الأوراق">
          <h3>تنظيف صور الأوراق القديمة</h3>
          <p className="text-sm nz-x-muted">
            تقرير قراءة فقط: بيحسب الأوراق المعتمدة من أكثر من 90 يوم وعليها درجات مسجلة. مفيش أي حذف بيحصل من هنا.
          </p>
          <CleanupDryRun />
        </div>
        <div className="nz-x-card nz-x-mb" aria-label="المهام المجدولة">
          <h3>المهام المجدولة (Vercel Cron)</h3>
          <ul className="space-y-2 text-sm">
            {CRONS.map((cron) => (
              <li key={cron.path} className="flex flex-wrap justify-between gap-2 border-b nz-x-line pb-2">
                <span className="nz-x-soft">{cron.label}</span>
                <span className="tabular-nums nz-x-muted">{cron.schedule}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs nz-x-muted">الجدولة من vercel.json. حالة آخر تشغيل لكل مهمة بتظهر في لوحة Vercel، ومفيش سجل تشغيل محفوظ في القاعدة نعرضه هنا بصدق.</p>
        </div>
      </section>
    </main>
  );
}
