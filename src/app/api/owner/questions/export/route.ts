import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout, parsePage } from "@/lib/owner-center";
import { optionsOf, parseQuestionFilters } from "@/lib/owner-question-shared";
import {
  applyQuestionFilters,
  applyQuestionSort,
  bankTable,
  duplicateOptionIds,
  guardOwnerApi,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** سقف التصدير المفلتر: حماية للقاعدة من سحب البنك كله في طلب واحد. */
const EXPORT_CAP = 5000;
const PAGE_CAP = 100;

interface ExportRow {
  id: string;
  subject: string | null;
  topic: string | null;
  level: string | null;
  stage: string | null;
  format: string | null;
  language: string | null;
  question: string | null;
  options: unknown;
  correct_index: number | null;
  model_answer: string | null;
  explanation: string | null;
  source: string | null;
  source_book: string | null;
  answer_status: string | null;
  hold_reason: string | null;
  needs_figure: boolean | null;
  has_figure: boolean | null;
  created_at: string | null;
}

/** تصدير CSV: الصفحة الحالية أو المفلتر كله بسقف آمن. */
export async function GET(request: Request) {
  const denied = await guardOwnerApi(request, { scope: "content.manage" });
  if (denied) return denied;

  const url = new URL(request.url);
  const filters = parseQuestionFilters(url.searchParams);
  const scope = url.searchParams.get("scope") === "page" ? "page" : "filtered";
  const { page, pageSize, from, to } = parsePage(url.searchParams, 25);
  const admin = createAdminClient();

  let query = bankTable(admin).select(
    "id, subject, topic, level, stage, format, language, question, options, correct_index, model_answer, explanation, source, source_book, answer_status, hold_reason, needs_figure, has_figure, created_at"
  );
  query = applyQuestionFilters(query, filters);
  if (filters.issue === "duplicate_options") {
    const ids = await duplicateOptionIds(admin, EXPORT_CAP);
    if (ids === null)
      return ownerJson({ error: "قائمة الاختيارات المكررة غير متاحة حاليًا." }, 500);
    query = query.in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  query = applyQuestionSort(query, filters.sort);
  query =
    scope === "page"
      ? query.range(from, Math.min(to, from + PAGE_CAP - 1))
      : query.range(0, EXPORT_CAP - 1);

  const { data, error } = await query.abortSignal(ownerTimeout(15000));
  if (error || !data) return ownerJson({ error: "تعذّر التصدير. جرّب تاني." }, 500);

  const rows = (data as ExportRow[]).map((row) => [
    row.id,
    row.subject,
    row.topic,
    row.level,
    row.stage,
    row.format,
    row.language,
    row.question,
    optionsOf(row.options).join(" | "),
    row.correct_index,
    row.model_answer,
    row.explanation,
    row.source,
    row.source_book,
    row.answer_status,
    row.hold_reason,
    row.needs_figure ? "1" : "0",
    row.has_figure ? "1" : "0",
    row.created_at,
  ]);

  await auditOwnerAction({
    action: "question.export",
    entityType: "question_bank",
    details: { scope, page: scope === "page" ? page : undefined, pageSize, rows: rows.length, filters },
  });

  return csvResponse(
    `questions-${scope}-${new Date().toISOString().slice(0, 10)}.csv`,
    [
      "id", "subject", "topic", "level", "stage", "format", "language", "question",
      "options", "correct_index", "model_answer", "explanation", "source", "source_book",
      "answer_status", "hold_reason", "needs_figure", "has_figure", "created_at",
    ],
    rows
  );
}
