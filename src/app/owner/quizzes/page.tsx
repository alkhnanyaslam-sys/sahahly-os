import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import {
  ASSESSMENT_TYPE_LABELS,
  QUIZ_SOURCE_LABELS,
  QUIZ_STATUS_LABELS,
  SUBMISSION_STATUS_LABELS,
  anyTable,
  avg,
  cleanParam,
  likePattern,
  pct,
  statusTone,
  studentNames,
  teacherNames,
} from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber, formatPercentAr } from "@/lib/utils";
import {EmptyState, Field, FilterForm, PageHead, Pagination, Stat, Tone, SectionTabs } from "@/components/owner/ui";
import { CopyAssessmentButton, QuizBuilder } from "./quizzes-client";

export const metadata: Metadata = { title: "الاختبارات" };
export const dynamic = "force-dynamic";

type Params = Record<string, string | undefined>;

const TABS = [
  { key: "sessions", label: "كويزات الطلاب" },
  { key: "assessments", label: "تقييمات المدرسين" },
  { key: "rounds", label: "جولات الامتحان" },
  { key: "builder", label: "منشئ اختبار" },
] as const;

function Tabs({ active }: { active: string }) {
  return (
    <nav aria-label="أقسام الاختبارات" className="flex flex-wrap gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={`/owner/quizzes?tab=${tab.key}`}
          aria-current={active === tab.key ? "page" : undefined}
          className={active === tab.key ? "btn btn-primary" : "btn btn-secondary"}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function detailHref(params: Params, id: string): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value && key !== "id") search.set(key, value);
  search.set("id", id);
  return `/owner/quizzes?${search.toString()}`;
}

async function SessionsTab({ params }: { params: Params }) {
  const admin = createAdminClient();
  const subject = cleanParam(params.subject);
  const status = cleanParam(params.status, 30);
  const source = cleanParam(params.source, 30);
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(params as Record<string, string>));

  let query = admin
    .from("quiz_sessions")
    .select("id, user_id, subject, topic, language, difficulty, num_questions, status, source, score, created_at, finished_at", {
      count: "exact",
    });
  if (subject) query = query.ilike("subject", likePattern(subject));
  if (status) query = query.eq("status", status as never);
  if (source) query = query.eq("source", source as never);
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to)
    .abortSignal(ownerTimeout(8000));
  const rows = (data ?? []) as Record<string, unknown>[];
  const names = await studentNames(admin, rows.map((row) => row.user_id as string));

  const detailId = cleanParam(params.id, 64);
  let detail: Record<string, unknown> | null = null;
  if (detailId) {
    const { data: row } = await admin
      .from("quiz_sessions")
      .select("id, user_id, subject, topic, difficulty, num_questions, status, source, score, questions, answers, created_at, started_at, finished_at")
      .eq("id", detailId)
      .abortSignal(ownerTimeout(8000))
      .maybeSingle();
    detail = (row as Record<string, unknown> | null) ?? null;
  }
  const detailQuestions = Array.isArray(detail?.questions) ? (detail.questions as Record<string, unknown>[]) : [];
  const detailAnswers = (detail?.answers ?? {}) as Record<string, unknown>;
  const answered = Object.keys(detailAnswers).length;

  return (
    <div className="space-y-4">
      <FilterForm action="/owner/quizzes">
        <input type="hidden" name="tab" value="sessions" />
        <Field label="المادة">
          <input className="input" name="subject" defaultValue={subject} placeholder="بحث بالمادة" />
        </Field>
        <Field label="الحالة">
          <select className="input" name="status" defaultValue={status}>
            <option value="">كل الحالات</option>
            {Object.entries(QUIZ_STATUS_LABELS).filter(([key]) => key !== "finished").map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="المصدر">
          <select className="input" name="source" defaultValue={source}>
            <option value="">كل المصادر</option>
            {Object.entries(QUIZ_SOURCE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </Field>
      </FilterForm>

      {error ? <div className="alert alert-error" role="alert">مقدرناش نقرا كويزات الطلاب دلوقتي.</div> : null}
      <p className="text-sm text-ink-muted">إجمالي المطابق للفلاتر: {formatNumber(count ?? 0)}</p>

      {rows.length === 0 && !error ? (
        <EmptyState title="مفيش كويزات مطابقة" description="جرّب توسّع الفلاتر." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-clean min-w-[820px]">
            <thead>
              <tr>
                <th scope="col">الطالب</th>
                <th scope="col">المادة / الموضوع</th>
                <th scope="col">الحالة</th>
                <th scope="col">المصدر</th>
                <th scope="col">الدرجة</th>
                <th scope="col">اتعمل</th>
                <th scope="col">التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)}>
                  <td>{names.get(String(row.user_id)) ?? "طالب"}</td>
                  <td>
                    <span className="font-bold text-ink">{String(row.subject ?? "—")}</span>
                    {row.topic ? <span className="block text-xs text-ink-muted">{String(row.topic)}</span> : null}
                  </td>
                  <td><Tone tone={statusTone(String(row.status))}>{QUIZ_STATUS_LABELS[String(row.status)] ?? String(row.status)}</Tone></td>
                  <td>{QUIZ_SOURCE_LABELS[String(row.source)] ?? String(row.source ?? "—")}</td>
                  <td className="tabular-nums">
                    {typeof row.score === "number"
                      ? `${formatNumber(row.score)} / ${formatNumber(Number(row.num_questions ?? 0))} (${formatPercentAr(pct(row.score, Number(row.num_questions)))})`
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap">{row.created_at ? formatDateTimeAr(String(row.created_at)) : "—"}</td>
                  <td><Link className="btn btn-ghost" href={detailHref(params, String(row.id))}>عرض</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/owner/quizzes" page={page} pages={pageCount(count, pageSize)} searchParams={params} />

      {detail ? (
        <section className="card p-5" aria-label="تفاصيل الكويز">
          <h2 className="text-lg font-extrabold text-ink">
            تفاصيل كويز {String(detail.subject ?? "")}
            {detail.topic ? ` — ${String(detail.topic)}` : ""}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            الحالة: {QUIZ_STATUS_LABELS[String(detail.status)] ?? String(detail.status)} · المصدر: {QUIZ_SOURCE_LABELS[String(detail.source)] ?? "—"} ·
            جاوب {formatNumber(answered)} من {formatNumber(Number(detail.num_questions ?? detailQuestions.length))} سؤال
            ({formatPercentAr(pct(answered, Number(detail.num_questions ?? detailQuestions.length)))})
            {typeof detail.score === "number" ? ` · الدرجة ${formatNumber(detail.score)}` : ""}
          </p>
          {detailQuestions.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">الأسئلة مش محفوظة في الجلسة دي (ممكن تكون لسه بتتولّد أو فشلت).</p>
          ) : (
            <ol className="mt-4 list-decimal space-y-4 ps-5">
              {detailQuestions.map((question, index) => {
                const chosen = detailAnswers[String(question.id ?? index + 1)];
                const options = Array.isArray(question.options) ? (question.options as string[]) : [];
                return (
                  <li key={index} className="text-sm leading-7 text-ink">
                    <p>{String(question.question ?? question.prompt ?? "سؤال بدون نص")}</p>
                    {options.length > 0 ? (
                      <ul className="mt-1 grid gap-1 text-ink-soft sm:grid-cols-2">
                        {options.map((option, optionIndex) => (
                          <li key={optionIndex} className={chosen === optionIndex ? "font-bold text-brand-deep dark:text-blue-300" : ""}>
                            {formatNumber(optionIndex + 1)}. {option}
                            {chosen === optionIndex ? " ← اختيار الطالب" : ""}
                          </li>
                        ))}
                      </ul>
                    ) : chosen !== undefined ? (
                      <p className="mt-1 text-ink-soft">إجابة الطالب: {String(chosen)}</p>
                    ) : (
                      <p className="mt-1 text-ink-muted">من غير إجابة.</p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <p className="mt-3 text-xs text-ink-muted">مفاتيح الإجابة الصحيحة محفوظة منفصلة ومش بتتعرض هنا.</p>
        </section>
      ) : detailId ? (
        <div className="alert alert-warning" role="alert">الكويز المطلوب مش موجود.</div>
      ) : null}
    </div>
  );
}

async function AssessmentsTab({ params }: { params: Params }) {
  const admin = createAdminClient();
  const q = cleanParam(params.q);
  const type = cleanParam(params.type, 30);
  const archived = cleanParam(params.archived, 10);
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(params as Record<string, string>));

  const buildQuery = (columns: string) => {
    let query = anyTable(admin, "assessments").select(columns, { count: "exact" });
    if (q) query = query.ilike("title", likePattern(q));
    if (type) query = query.eq("type", type);
    if (archived === "yes") query = query.not("archived_at", "is", null);
    if (archived === "no") query = query.is("archived_at", null);
    return query.order("created_at", { ascending: false }).range(from, to).abortSignal(ownerTimeout(8000));
  };
  // أعمدة المالك من migration 050؛ قبل تطبيقها نرجع للأعمدة القديمة.
  let { data, count, error } = await buildQuery(
    "id, teacher_id, group_id, owner_id, owner_status, title, type, total_marks, deadline, archived_at, created_at"
  );
  if (error && /owner_id|owner_status/.test(error.message ?? "")) {
    ({ data, count, error } = await buildQuery(
      "id, teacher_id, group_id, title, type, total_marks, deadline, archived_at, created_at"
    ));
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  const ids = rows.map((row) => String(row.id));
  const names = await teacherNames(admin, rows.map((row) => row.teacher_id as string));

  const attemptsByAssessment = new Map<string, { count: number; percents: number[] }>();
  const submissionsByAssessment = new Map<string, number>();
  const questionsByAssessment = new Map<string, number>();
  if (ids.length > 0) {
    const [attempts, submissions, questions] = await Promise.all([
      anyTable(admin, "assessment_attempts")
        .select("assessment_id, score, max_score")
        .in("assessment_id", ids)
        .limit(2000)
        .abortSignal(ownerTimeout(8000)),
      admin.from("submissions").select("assessment_id").in("assessment_id", ids).limit(2000).abortSignal(ownerTimeout(8000)),
      anyTable(admin, "assessment_questions").select("assessment_id").in("assessment_id", ids).limit(2000).abortSignal(ownerTimeout(8000)),
    ]);
    for (const row of (attempts.data ?? []) as Record<string, unknown>[]) {
      const key = String(row.assessment_id);
      const entry = attemptsByAssessment.get(key) ?? { count: 0, percents: [] };
      entry.count += 1;
      const percent = pct(Number(row.score), Number(row.max_score));
      if (percent !== null) entry.percents.push(percent);
      attemptsByAssessment.set(key, entry);
    }
    for (const row of (submissions.data ?? []) as { assessment_id: string }[]) {
      submissionsByAssessment.set(row.assessment_id, (submissionsByAssessment.get(row.assessment_id) ?? 0) + 1);
    }
    for (const row of (questions.data ?? []) as Record<string, unknown>[]) {
      const key = String(row.assessment_id);
      questionsByAssessment.set(key, (questionsByAssessment.get(key) ?? 0) + 1);
    }
  }

  const detailId = cleanParam(params.id, 64);
  let detail: Record<string, unknown> | null = null;
  let detailQuestions: Record<string, unknown>[] = [];
  let detailAttempts: Record<string, unknown>[] = [];
  let detailSubmissions: Record<string, unknown>[] = [];
  if (detailId) {
    const [assessment, questions, attempts, submissions] = await Promise.all([
      anyTable(admin, "assessments")
        .select("id, teacher_id, title, type, total_marks, deadline, archived_at, created_at")
        .eq("id", detailId)
        .abortSignal(ownerTimeout(8000))
        .maybeSingle(),
      anyTable(admin, "assessment_questions")
        .select("id, position, prompt, options, correct_index, points")
        .eq("assessment_id", detailId)
        .order("position", { ascending: true })
        .limit(200)
        .abortSignal(ownerTimeout(8000)),
      anyTable(admin, "assessment_attempts")
        .select("id, student_id, score, max_score, status, submitted_at")
        .eq("assessment_id", detailId)
        .order("submitted_at", { ascending: false })
        .limit(100)
        .abortSignal(ownerTimeout(8000)),
      admin
        .from("submissions")
        .select("id, status, ai_score, final_score, submitted_at")
        .eq("assessment_id", detailId)
        .order("submitted_at", { ascending: false })
        .limit(100)
        .abortSignal(ownerTimeout(8000)),
    ]);
    detail = (assessment.data as Record<string, unknown> | null) ?? null;
    detailQuestions = (questions.data ?? []) as Record<string, unknown>[];
    detailAttempts = (attempts.data ?? []) as Record<string, unknown>[];
    detailSubmissions = (submissions.data ?? []) as Record<string, unknown>[];
  }
  const detailStudentNames = await studentNames(admin, detailAttempts.map((row) => row.student_id as string));
  const detailAvg = avg(
    detailAttempts.map((row) => pct(Number(row.score), Number(row.max_score))).filter((v): v is number => v !== null)
  );

  return (
    <div className="space-y-4">
      <FilterForm action="/owner/quizzes">
        <input type="hidden" name="tab" value="assessments" />
        <Field label="بحث بالعنوان">
          <input className="input" name="q" defaultValue={q} />
        </Field>
        <Field label="النوع">
          <select className="input" name="type" defaultValue={type}>
            <option value="">كل الأنواع</option>
            {Object.entries(ASSESSMENT_TYPE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="الأرشفة">
          <select className="input" name="archived" defaultValue={archived}>
            <option value="">الكل</option>
            <option value="no">نشط</option>
            <option value="yes">مؤرشف</option>
          </select>
        </Field>
      </FilterForm>

      {error ? <div className="alert alert-error" role="alert">مقدرناش نقرا التقييمات دلوقتي.</div> : null}
      <p className="text-sm text-ink-muted">إجمالي المطابق للفلاتر: {formatNumber(count ?? 0)} (أعداد المحاولات/الأسئلة محسوبة من أحدث 2000 صف مرتبط بالصفحة دي)</p>

      {rows.length === 0 && !error ? (
        <EmptyState title="مفيش تقييمات مطابقة" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-clean min-w-[900px]">
            <thead>
              <tr>
                <th scope="col">العنوان</th>
                <th scope="col">المدرس</th>
                <th scope="col">النوع</th>
                <th scope="col">الحالة</th>
                <th scope="col">أسئلة إلكترونية</th>
                <th scope="col">محاولات / تسليمات</th>
                <th scope="col">متوسط المحاولات</th>
                <th scope="col">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const id = String(row.id);
                const attempts = attemptsByAssessment.get(id);
                const mean = attempts ? avg(attempts.percents) : null;
                return (
                  <tr key={id}>
                    <td>
                      <span className="font-bold text-ink">{String(row.title ?? "—")}</span>
                      <span className="block text-xs text-ink-muted">
                        الدرجة الكلية {formatNumber(Number(row.total_marks ?? 0))}
                        {row.deadline ? ` · الموعد ${formatDateTimeAr(String(row.deadline))}` : ""}
                      </span>
                    </td>
                    <td>{row.owner_id ? "مالك المنصة" : (names.get(String(row.teacher_id)) ?? "مدرس")}</td>
                    <td>{ASSESSMENT_TYPE_LABELS[String(row.type)] ?? String(row.type)}</td>
                    <td>
                      {row.archived_at ? (
                        <Tone tone="quiet">مؤرشف</Tone>
                      ) : row.owner_id ? (
                        row.owner_status === "published" ? (
                          <Tone tone="success">مالك — منشور</Tone>
                        ) : (
                          <Tone tone="warning">مالك — مسودة</Tone>
                        )
                      ) : (
                        <Tone tone="success">نشط</Tone>
                      )}
                    </td>
                    <td className="tabular-nums">{formatNumber(questionsByAssessment.get(id) ?? 0)}</td>
                    <td className="tabular-nums">
                      {formatNumber(attempts?.count ?? 0)} / {formatNumber(submissionsByAssessment.get(id) ?? 0)}
                    </td>
                    <td className="tabular-nums">{mean !== null ? formatPercentAr(mean) : "—"}</td>
                    <td>
                      <div className="flex flex-wrap gap-2">
                        <Link className="btn btn-ghost" href={detailHref(params, id)}>عرض</Link>
                        <CopyAssessmentButton id={id} title={String(row.title ?? "")} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/owner/quizzes" page={page} pages={pageCount(count, pageSize)} searchParams={params} />

      {detail ? (
        <section className="card space-y-4 p-5" aria-label="تفاصيل التقييم">
          <div>
            <h2 className="text-lg font-extrabold text-ink">{String(detail.title ?? "")}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {ASSESSMENT_TYPE_LABELS[String(detail.type)] ?? String(detail.type)} · الدرجة الكلية {formatNumber(Number(detail.total_marks ?? 0))} ·
              {detail.archived_at ? " مؤرشف" : " نشط"} · محاولات إلكترونية {formatNumber(detailAttempts.length)}
              {detailAvg !== null ? ` · متوسطها ${formatPercentAr(detailAvg)}` : ""} · تسليمات ورقية {formatNumber(detailSubmissions.length)}
            </p>
          </div>
          <div>
            <h3 className="font-extrabold text-ink">الأسئلة الإلكترونية المرتبطة ({formatNumber(detailQuestions.length)})</h3>
            {detailQuestions.length === 0 ? (
              <p className="mt-1 text-sm text-ink-muted">مفيش أسئلة إلكترونية مرتبطة — التقييم ده ورقي/تصحيح ذكي على الأغلب.</p>
            ) : (
              <ol className="mt-2 list-decimal space-y-3 ps-5">
                {detailQuestions.map((question) => {
                  const options = Array.isArray(question.options) ? (question.options as string[]) : [];
                  return (
                    <li key={String(question.id)} className="text-sm leading-7 text-ink">
                      {String(question.prompt ?? "")}
                      <span className="text-xs text-ink-muted"> ({formatNumber(Number(question.points ?? 0))} درجة)</span>
                      {options.length > 0 ? (
                        <ul className="mt-1 grid gap-1 text-ink-soft sm:grid-cols-2">
                          {options.map((option, index) => (
                            <li key={index} className={index === Number(question.correct_index) ? "font-bold text-success-700" : ""}>
                              {formatNumber(index + 1)}. {option}
                              {index === Number(question.correct_index) ? <Check size={14} className="ms-1 inline text-brand-teal" aria-label="الإجابة الصحيحة" /> : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="font-extrabold text-ink">أحدث المحاولات الإلكترونية</h3>
              {detailAttempts.length === 0 ? (
                <p className="mt-1 text-sm text-ink-muted">مفيش محاولات لسه.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm text-ink-soft">
                  {detailAttempts.slice(0, 20).map((attempt) => (
                    <li key={String(attempt.id)}>
                      {detailStudentNames.get(String(attempt.student_id)) ?? "طالب"} — {formatNumber(Number(attempt.score ?? 0))}/
                      {formatNumber(Number(attempt.max_score ?? 0))} ({formatPercentAr(pct(Number(attempt.score), Number(attempt.max_score)))}) ·
                      {attempt.status === "approved" ? " معتمدة" : " متسلّمة"} · {attempt.submitted_at ? formatDateTimeAr(String(attempt.submitted_at)) : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="font-extrabold text-ink">أحدث التسليمات الورقية</h3>
              {detailSubmissions.length === 0 ? (
                <p className="mt-1 text-sm text-ink-muted">مفيش تسليمات ورقية.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm text-ink-soft">
                  {detailSubmissions.slice(0, 20).map((submission) => (
                    <li key={String(submission.id)}>
                      {SUBMISSION_STATUS_LABELS[String(submission.status)] ?? String(submission.status)} · درجة نهائية{" "}
                      {submission.final_score !== null && submission.final_score !== undefined
                        ? formatNumber(Number(submission.final_score))
                        : "—"}
                      {submission.ai_score !== null && submission.ai_score !== undefined
                        ? ` · درجة AI ${formatNumber(Number(submission.ai_score))}`
                        : ""}{" "}
                      · {submission.submitted_at ? formatDateTimeAr(String(submission.submitted_at)) : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : detailId ? (
        <div className="alert alert-warning" role="alert">التقييم المطلوب مش موجود.</div>
      ) : null}
    </div>
  );
}

async function RoundsTab({ params }: { params: Params }) {
  const admin = createAdminClient();
  const subject = cleanParam(params.subject);
  const status = cleanParam(params.status, 30);
  const { page, pageSize, from, to } = parsePage(new URLSearchParams(params as Record<string, string>));

  let query = anyTable(admin, "exam_rounds").select(
    "id, user_id, subject, score, total, status, created_at, finished_at",
    { count: "exact" }
  );
  if (subject) query = query.ilike("subject", likePattern(subject));
  if (status) query = query.eq("status", status);
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to)
    .abortSignal(ownerTimeout(8000));
  const rows = (data ?? []) as Record<string, unknown>[];
  const names = await studentNames(admin, rows.map((row) => row.user_id as string));

  return (
    <div className="space-y-4">
      <FilterForm action="/owner/quizzes">
        <input type="hidden" name="tab" value="rounds" />
        <Field label="المادة">
          <input className="input" name="subject" defaultValue={subject} />
        </Field>
        <Field label="الحالة">
          <select className="input" name="status" defaultValue={status}>
            <option value="">الكل</option>
            <option value="in_progress">جارية</option>
            <option value="finished">خلصت</option>
          </select>
        </Field>
      </FilterForm>
      {error ? <div className="alert alert-error" role="alert">مقدرناش نقرا جولات الامتحان دلوقتي.</div> : null}
      <p className="text-sm text-ink-muted">إجمالي المطابق للفلاتر: {formatNumber(count ?? 0)}</p>
      {rows.length === 0 && !error ? (
        <EmptyState title="مفيش جولات مطابقة" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-clean min-w-[720px]">
            <thead>
              <tr>
                <th scope="col">الطالب</th>
                <th scope="col">المادة</th>
                <th scope="col">الحالة</th>
                <th scope="col">الدرجة</th>
                <th scope="col">بدأت</th>
                <th scope="col">خلصت</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)}>
                  <td>{names.get(String(row.user_id)) ?? "طالب"}</td>
                  <td className="font-bold text-ink">{String(row.subject ?? "—")}</td>
                  <td><Tone tone={statusTone(String(row.status))}>{QUIZ_STATUS_LABELS[String(row.status)] ?? String(row.status)}</Tone></td>
                  <td className="tabular-nums">
                    {typeof row.score === "number"
                      ? `${formatNumber(row.score)} / ${formatNumber(Number(row.total ?? 0))} (${formatPercentAr(pct(row.score, Number(row.total)))})`
                      : `— / ${formatNumber(Number(row.total ?? 0))}`}
                  </td>
                  <td className="whitespace-nowrap">{row.created_at ? formatDateTimeAr(String(row.created_at)) : "—"}</td>
                  <td className="whitespace-nowrap">{row.finished_at ? formatDateTimeAr(String(row.finished_at)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/owner/quizzes" page={page} pages={pageCount(count, pageSize)} searchParams={params} />
    </div>
  );
}

export default async function OwnerQuizzesPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireAdminScope("quizzes.view");
  const params = await searchParams;
  const tab = TABS.some((item) => item.key === params.tab) ? (params.tab as string) : "sessions";

  const admin = createAdminClient();
  const [sessions, assessments, rounds] = await Promise.all([
    admin.from("quiz_sessions").select("id", { count: "exact", head: true }).abortSignal(ownerTimeout()),
    anyTable(admin, "assessments").select("id", { count: "exact", head: true }).abortSignal(ownerTimeout()),
    anyTable(admin, "exam_rounds").select("id", { count: "exact", head: true }).abortSignal(ownerTimeout()),
  ]);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionTabs active="/owner/quizzes" items={[{ href: "/owner/quizzes", label: "الاختبارات" }, { href: "/owner/results", label: "النتائج" }]} />
      <PageHead
        title="الاختبارات"
        description="كويزات الطلاب وتقييمات المدرسين وجولات الامتحان، ومنشئ اختبار باسم المالك من بنك الأسئلة (حفظ مسودة ونشر داخلي وأرشفة منطقية). مفيش حذف نتائج من هنا."
      />
      <section className="grid gap-4 sm:grid-cols-3" aria-label="أعداد الاختبارات">
        <Stat label="كويزات الطلاب" value={sessions.error ? "—" : (sessions.count ?? 0)} detail="كل الجلسات المحفوظة" href="/owner/quizzes?tab=sessions" />
        <Stat label="تقييمات المدرسين" value={assessments.error ? "—" : (assessments.count ?? 0)} detail="واجبات وكويزات وامتحانات تجريبية" href="/owner/quizzes?tab=assessments" />
        <Stat label="جولات الامتحان" value={rounds.error ? "—" : (rounds.count ?? 0)} detail="جولات من بنك الأسئلة" href="/owner/quizzes?tab=rounds" />
      </section>
      <Tabs active={tab} />
      {tab === "sessions" ? <SessionsTab params={params} /> : null}
      {tab === "assessments" ? <AssessmentsTab params={params} /> : null}
      {tab === "rounds" ? <RoundsTab params={params} /> : null}
      {tab === "builder" ? <QuizBuilder /> : null}
    </main>
  );
}
