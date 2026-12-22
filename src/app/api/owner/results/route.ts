import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { anyTable, cleanParam, guardOwnerApi, likePattern, pct, resolvePeriod, studentNames } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** تصدير النتائج المكتملة CSV بنفس فلاتر صفحة النتائج (حد أقصى 1000 صف لكل نوع). */
export async function GET(request: Request) {
  const denied = await guardOwnerApi(request, "results.view");
  if (denied) return denied;

  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const subject = cleanParam(params.subject);
  const kind = ["all", "quiz", "round", "attempt"].includes(params.kind ?? "") ? params.kind : "all";
  const period = resolvePeriod(params);
  const admin = createAdminClient();

  const rows: (string | number | null)[][] = [];
  const userIds: string[] = [];
  type Pending = { kind: string; userId: string | null; subject: string; score: number | null; total: number | null; percent: number | null; status: string; at: string };
  const pending: Pending[] = [];

  if (kind === "all" || kind === "quiz") {
    let query = admin
      .from("quiz_sessions")
      .select("user_id, subject, topic, score, num_questions, status, finished_at, created_at")
      .eq("status", "submitted")
      .not("score", "is", null);
    if (subject) query = query.ilike("subject", likePattern(subject));
    if (period.fromIso) query = query.gte("created_at", period.fromIso);
    if (period.toIso) query = query.lte("created_at", period.toIso);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) return ownerJson({ error: "مقدرناش نقرا نتائج الكويزات." }, 500);
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      userIds.push(String(row.user_id));
      pending.push({
        kind: "كويز طالب",
        userId: String(row.user_id),
        subject: `${String(row.subject ?? "")}${row.topic ? ` — ${String(row.topic)}` : ""}`,
        score: typeof row.score === "number" ? row.score : null,
        total: Number(row.num_questions ?? 0) || null,
        percent: pct(typeof row.score === "number" ? row.score : null, Number(row.num_questions)),
        status: String(row.status),
        at: String(row.finished_at ?? row.created_at ?? ""),
      });
    }
  }

  if (kind === "all" || kind === "round") {
    let query = anyTable(admin, "exam_rounds")
      .select("user_id, subject, score, total, status, finished_at, created_at")
      .eq("status", "finished")
      .not("score", "is", null);
    if (subject) query = query.ilike("subject", likePattern(subject));
    if (period.fromIso) query = query.gte("created_at", period.fromIso);
    if (period.toIso) query = query.lte("created_at", period.toIso);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) return ownerJson({ error: "مقدرناش نقرا نتائج الجولات." }, 500);
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      userIds.push(String(row.user_id));
      pending.push({
        kind: "جولة امتحان",
        userId: String(row.user_id),
        subject: String(row.subject ?? ""),
        score: typeof row.score === "number" ? row.score : null,
        total: Number(row.total ?? 0) || null,
        percent: pct(typeof row.score === "number" ? row.score : null, Number(row.total)),
        status: String(row.status),
        at: String(row.finished_at ?? row.created_at ?? ""),
      });
    }
  }

  if (kind === "all" || kind === "attempt") {
    // محاولات التقييمات مالهاش مادة مباشرة، ففلتر المادة مش بيطبق عليها.
    let query = anyTable(admin, "assessment_attempts").select(
      "student_id, assessment_id, score, max_score, status, submitted_at"
    );
    if (period.fromIso) query = query.gte("submitted_at", period.fromIso);
    if (period.toIso) query = query.lte("submitted_at", period.toIso);
    const { data, error } = await query.order("submitted_at", { ascending: false }).limit(1000).abortSignal(ownerTimeout(8000));
    if (error) return ownerJson({ error: "مقدرناش نقرا محاولات التقييمات." }, 500);
    const attempts = (data ?? []) as Record<string, unknown>[];
    const assessmentIds = [...new Set(attempts.map((row) => String(row.assessment_id)))].slice(0, 200);
    const titles = new Map<string, string>();
    if (assessmentIds.length > 0) {
      const { data: assessments } = await anyTable(admin, "assessments")
        .select("id, title")
        .in("id", assessmentIds)
        .abortSignal(ownerTimeout());
      for (const row of (assessments ?? []) as Record<string, unknown>[]) {
        titles.set(String(row.id), String(row.title ?? ""));
      }
    }
    for (const row of attempts) {
      userIds.push(String(row.student_id));
      pending.push({
        kind: "محاولة تقييم",
        userId: String(row.student_id),
        subject: titles.get(String(row.assessment_id)) ?? "تقييم",
        score: Number(row.score ?? 0),
        total: Number(row.max_score ?? 0) || null,
        percent: pct(Number(row.score), Number(row.max_score)),
        status: String(row.status),
        at: String(row.submitted_at ?? ""),
      });
    }
  }

  const names = await studentNames(admin, userIds);
  pending.sort((a, b) => (a.at < b.at ? 1 : -1));
  for (const item of pending) {
    rows.push([
      item.kind,
      item.userId ? (names.get(item.userId) ?? "") : "",
      item.subject,
      item.score,
      item.total,
      item.percent,
      item.status,
      item.at,
    ]);
  }

  await auditOwnerAction({
    action: "owner.results.export",
    entityType: "results",
    details: { kind, subject: subject || null, period: period.key, rows: rows.length },
  });

  return csvResponse(
    "owner-results.csv",
    ["النوع", "الطالب", "المادة/التقييم", "الدرجة", "من", "النسبة %", "الحالة", "التاريخ"],
    rows
  );
}
