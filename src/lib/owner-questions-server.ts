import { createHash } from "node:crypto";
import { ApiAuthError, getPlatformAdmin, requireApiAdminScope, type AdminScope } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson, ownerTimeout } from "@/lib/owner-center";
import {
  isDocumentedAllowedSourceBook,
  isMinistrySourceName,
  INTERNAL_SOURCE_BOOK,
  type SourceBookGateRow,
} from "@/lib/source-books";
import { createAdminClient } from "@/lib/supabase/server";
import {
  PUBLISHABLE_STATUSES,
  type QuestionFilters,
  type QuestionInput,
} from "@/lib/owner-question-shared";

/**
 * منطق خادمي لبنك الأسئلة في مركز المالك.
 *
 * دلالات الحالة (من question-bank-paper.isPrintable وstudent-track وsource-books):
 * - answer_status القابلة للخدمة: official/derived/published_third_party فقط.
 *   held/missing خارج الخدمة تمامًا، وheld يشترط hold_reason.
 * - row_state: null أو ready = مسموح، غير ذلك (waiting_confirmation/rejected)
 *   يوقف الصف حتى لو حالته قابلة للنشر. لا نكتب row_state هنا حتى لا ندهس
 *   حالات تأكيد قائمة؛ الحجز/الإخفاء يتم عبر answer_status=held + سبب.
 * - مصدر الكتاب يحكمه source_books + BOOKS_GATE: النشر من هنا لا يفتح مصدرًا
 *   تجاريًا غير موثّق؛ إلغاء الحجز/النشر مسموح فقط لمصدر موثّق مسموح.
 */

// eslint-disable-next-line
export type AnyQuery = any;

export function bankTable(admin: ReturnType<typeof createAdminClient>): AnyQuery {
  // eslint-disable-next-line
  return (admin.from("question_bank" as never) as any) as AnyQuery;
}

export function tableOf(
  admin: ReturnType<typeof createAdminClient>,
  name: string
): AnyQuery {
  // eslint-disable-next-line
  return (admin.from(name as never) as any) as AnyQuery;
}

/** بصمة السؤال: نفس حساب harvestQuestions (sha256 للنص المجرّد). */
export function questionHash(question: string): string {
  return createHash("sha256").update(question.trim()).digest("hex");
}

/**
 * حماية API الإدارة: نفس المصدر للكتابات + نطاق الدور المطلوب.
 * يرجع رد خطأ أو null، ورفض إداري معروف بيتسجل في التدقيق.
 */
export async function guardOwnerApi(
  request: Request,
  options: { write?: boolean; scope: AdminScope }
): Promise<Response | null> {
  if (options.write && !isSameOrigin(request)) {
    return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  }
  try {
    await requireApiAdminScope(options.scope);
    return null;
  } catch (error) {
    const actor = await getPlatformAdmin().catch(() => null);
    if (actor) {
      await auditOwnerAction({
        action: "admin.scope.denied",
        entityType: "admin_scope",
        entityId: options.scope,
        outcome: "blocked",
        details: { path: new URL(request.url).pathname, method: request.method },
      });
    }
    if (error instanceof ApiAuthError) return ownerJson({ error: error.message }, 403);
    return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  }
}

function escapeIlike(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`);
}

/** يطبّق فلاتر القائمة على استعلام question_bank (من غير ترتيب/ترقيم). */
export function applyQuestionFilters(query: AnyQuery, filters: QuestionFilters): AnyQuery {
  let next = query;
  if (filters.subject) next = next.eq("subject", filters.subject);
  if (filters.answerStatus) next = next.eq("answer_status", filters.answerStatus);
  if (filters.sourceBook) next = next.eq("source_book", filters.sourceBook);
  if (filters.format) next = next.eq("format", filters.format);
  if (filters.language) next = next.eq("language", filters.language);
  if (filters.needsFigure === "1") next = next.eq("needs_figure", true);
  if (filters.needsFigure === "0")
    next = next.or("needs_figure.is.null,needs_figure.eq.false");
  if (filters.topic) next = next.ilike("topic", `%${escapeIlike(filters.topic)}%`);
  if (filters.q) next = next.ilike("question", `%${escapeIlike(filters.q)}%`);
  if (filters.holdReason) next = next.eq("hold_reason", filters.holdReason);
  switch (filters.issue) {
    case "no_explanation":
      next = next.is("explanation", null);
      break;
    case "no_topic":
      next = next.is("topic", null);
      break;
    case "missing_figure":
      next = next.eq("needs_figure", true).or("figures.is.null,figures.eq.[]");
      break;
    case "no_correct_index":
      next = next.is("correct_index", null);
      break;
    default:
      break;
  }
  return next;
}

export function applyQuestionSort(query: AnyQuery, sort: string): AnyQuery {
  switch (sort) {
    case "oldest":
      return query.order("created_at", { ascending: true });
    case "subject":
      return query.order("subject", { ascending: true }).order("created_at", { ascending: false });
    case "updated":
      return query.order("updated_at", { ascending: false, nullsFirst: false });
    default:
      return query.order("created_at", { ascending: false });
  }
}

/**
 * معرّفات أسئلة الاختيارات المكررة من الـview (سقف آمن).
 * يرجع null لو الـview غير متاحة في البيئة.
 */
export async function duplicateOptionIds(
  admin: ReturnType<typeof createAdminClient>,
  limit = 1000
): Promise<string[] | null> {
  const { data, error } = await tableOf(admin, "v_duplicate_option_rows")
    .select("id")
    .limit(limit)
    .abortSignal(ownerTimeout());
  if (error || !data) return null;
  return (data as { id: string }[]).map((row) => row.id).filter(Boolean);
}

export interface SourceBookRow extends SourceBookGateRow {
  license_note?: string | null;
  updated_at?: string | null;
}

/** سجل مصادر البنك كله (جدول صغير) — للفلاتر وحكم النشر. */
export async function loadSourceBooks(
  admin: ReturnType<typeof createAdminClient>
): Promise<{ rows: SourceBookRow[]; error: string | null }> {
  const { data, error } = await tableOf(admin, "source_books")
    .select("name, kind, serving, license_status, license_note, updated_at")
    .order("name", { ascending: true })
    .limit(500)
    .abortSignal(ownerTimeout());
  if (error || !data) return { rows: [], error: "تعذّرت قراءة سجل مصادر البنك." };
  return { rows: data as SourceBookRow[], error: null };
}

/**
 * هل يجوز نشر/إلغاء حجز سؤال من المصدر ده؟
 * فقط مصدر موثّق مسموح (وزاري/داخلي/مرخّص وserving مفتوح) حسب بوابة
 * source-books نفسها. المصدر التجاري غير الموثّق يفضل محجوزًا مهما كانت
 * حالة السؤال — BOOKS_GATE لا تُمس من هنا.
 */
export function sourcePublishable(
  sourceBook: string | null | undefined,
  sourceBooks: SourceBookRow[]
): { ok: boolean; reason?: string } {
  const name = (sourceBook ?? "").trim();
  if (!name)
    return { ok: false, reason: "السؤال بلا مصدر مسجل، فلا يُنشر حتى يُوثّق مصدره." };
  if (name === INTERNAL_SOURCE_BOOK) {
    const row = sourceBooks.find((book) => book.name === name);
    if (row && row.serving === false)
      return { ok: false, reason: "المصدر الداخلي مقفول حاليًا (serving=false)." };
    return { ok: true };
  }
  const row = sourceBooks.find((book) => book.name === name);
  if (!row) {
    if (isMinistrySourceName(name)) return { ok: true };
    return {
      ok: false,
      reason: `المصدر «${name}» غير مسجل في سجل المصادر، فلا يُنشر حتى يُوثّق ترخيصه.`,
    };
  }
  if (isDocumentedAllowedSourceBook(row)) return { ok: true };
  return {
    ok: false,
    reason: `المصدر «${name}» غير موثّق الترخيص أو مقفول الخدمة، فيفضل السؤال محجوزًا.`,
  };
}

export interface BankRowLite {
  id: string;
  subject: string | null;
  topic: string | null;
  format: string | null;
  question: string | null;
  options: unknown;
  correct_index: number | null;
  explanation: string | null;
  model_answer: string | null;
  source_book: string | null;
  answer_status: string | null;
  needs_figure: boolean | null;
  figures: unknown;
  row_state: string | null;
}

/** اكتمال الصف للنشر: اختيارات وإجابة وشرح، وصورة لو محتاجها. */
export function rowPublishBlockers(row: BankRowLite): string[] {
  const blockers: string[] = [];
  if (!row.question?.trim()) blockers.push("نص السؤال فارغ");
  if (!row.topic?.trim()) blockers.push("بلا موضوع مصنّف");
  const options = Array.isArray(row.options) ? row.options : [];
  if ((row.format ?? "mcq") === "mcq") {
    if (options.length < 4) blockers.push("أقل من 4 اختيارات");
    if (row.correct_index === null || row.correct_index >= options.length)
      blockers.push("بلا فهرس إجابة صحيح");
  }
  if (!row.explanation?.trim()) blockers.push("بلا شرح");
  const figureCount = Array.isArray(row.figures) ? row.figures.length : 0;
  if (row.needs_figure === true && figureCount === 0)
    blockers.push("يحتاج صورة وبلا صورة مرفقة");
  if (row.row_state && row.row_state !== "ready")
    blockers.push(`حالة الصف «${row.row_state}» توقفه عن الخدمة`);
  return blockers;
}

/** صفوف الإدخال/التحديث من مدخل محقّق. held يمسح أي حالة نشر سابقة. */
export function questionRowFromInput(input: QuestionInput): Record<string, unknown> {
  return {
    subject: input.subject.trim().slice(0, 120),
    topic: input.topic.trim().slice(0, 200) || null,
    level: input.level.trim().slice(0, 120) || null,
    stage: input.stage.trim().slice(0, 120) || null,
    format: input.format,
    language: input.language,
    question: input.question.trim(),
    options: input.options.map((option) => option.trim()).filter(Boolean),
    correct_index: input.correctIndex,
    model_answer: input.modelAnswer.trim() || null,
    explanation: input.explanation.trim() || null,
    source_book: input.sourceBook.trim().slice(0, 200) || null,
    answer_status: input.answerStatus,
    hold_reason: input.answerStatus === "held" ? input.holdReason.trim().slice(0, 500) : null,
    question_hash: questionHash(input.question),
    updated_at: new Date().toISOString(),
  };
}

/** يقرأ مدخل سؤال من جسم طلب JSON (إنشاء/تعديل). */
export function parseQuestionInput(body: Record<string, unknown>): QuestionInput {
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");
  const options = Array.isArray(body.options)
    ? body.options.map((option) => (typeof option === "string" ? option : String(option ?? "")))
    : [];
  const correctIndex =
    typeof body.correctIndex === "number" && Number.isInteger(body.correctIndex)
      ? body.correctIndex
      : null;
  return {
    subject: text("subject"),
    topic: text("topic"),
    level: text("level"),
    stage: text("stage"),
    format: text("format") || "mcq",
    language: text("language") || "ar",
    question: text("question"),
    options,
    correctIndex,
    modelAnswer: text("modelAnswer"),
    explanation: text("explanation"),
    sourceBook: text("sourceBook"),
    answerStatus: text("answerStatus") || "held",
    holdReason: text("holdReason"),
  };
}

/**
 * فحص النشر المشترك للإنشاء والتعديل: حالة قابلة للنشر لا تُحفظ إلا لمصدر
 * موثّق مسموح. يرجع رسالة خطأ أو null.
 */
export async function publishGateError(
  admin: ReturnType<typeof createAdminClient>,
  input: QuestionInput
): Promise<string | null> {
  if (!(PUBLISHABLE_STATUSES as readonly string[]).includes(input.answerStatus)) return null;
  const { rows, error } = await loadSourceBooks(admin);
  if (error) return error;
  if (!input.sourceBook.trim())
    return "حدّد مصدر الكتاب قبل النشر — سؤال بلا مصدر لا يصل للطالب العادي.";
  const verdict = sourcePublishable(input.sourceBook, rows);
  return verdict.ok ? null : verdict.reason ?? "المصدر غير مسموح بالنشر.";
}
