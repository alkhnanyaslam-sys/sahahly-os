/**
 * منطق نقي لمنشئ اختبار المالك (قابل للاختبار من غير قاعدة بيانات).
 *
 * قواعد ثابتة:
 * - الحفظ مسودة باسم المالك فقط (owner_id)، بلا مدرس وبلا مجموعة،
 *   فلا يظهر الاختبار لأي مدرس أو طالب.
 * - النشر (published) اعتماد داخلي من المالك، ويشترط أن كل سؤال
 *   حالته قابلة للخدمة أصلًا (official/derived/published_third_party).
 *   سؤال محجوز/تجاري لا يُنشر من هنا، وBOOKS_GATE لا تُمس.
 * - أسئلة الصور/الأشكال لا تُحفظ في assessment_questions (مفيش عمود
 *   صورة هناك) بدل حفظ سؤال ناقص يضلّل.
 */

export const OWNER_QUIZ_PUBLISHABLE_STATUSES = [
  "official",
  "derived",
  "published_third_party",
] as const;

export interface BankQuestionForOwnerQuiz {
  id: string;
  question: string | null;
  options: unknown;
  correct_index: number | null;
  model_answer?: string | null;
  explanation?: string | null;
  answer_status: string | null;
  has_figure?: boolean | null;
  needs_figure?: boolean | null;
}

export interface OwnerQuizQuestionRow {
  position: number;
  prompt: string;
  options: string[];
  correct_index: number;
  points: number;
  bank_question_id: string;
  model_answer: string | null;
  explanation: string | null;
}

export type OwnerQuizValidation =
  | { ok: true; rows: OwnerQuizQuestionRow[]; totalMarks: number; heldCount: number }
  | { ok: false; error: string; invalidIds: string[] };

export function isPublishableStatus(status: string | null | undefined): boolean {
  return (OWNER_QUIZ_PUBLISHABLE_STATUSES as readonly string[]).includes(status ?? "");
}

/**
 * يتحقق من أسئلة البنك المختارة بالترتيب المطلوب ويحوّلها لصفوف
 * assessment_questions. أي سؤال ناقص/غير صالح يوقف الحفظ كله
 * (لا حفظ جزئي صامت).
 */
export function buildOwnerQuizRows(
  orderedIds: string[],
  found: BankQuestionForOwnerQuiz[],
  pointsPerQuestion: number
): OwnerQuizValidation {
  if (orderedIds.length === 0) {
    return { ok: false, error: "اختار سؤال واحد على الأقل.", invalidIds: [] };
  }
  if (new Set(orderedIds).size !== orderedIds.length) {
    return { ok: false, error: "فيه سؤال مكرر في الاختيار.", invalidIds: [] };
  }
  if (!Number.isFinite(pointsPerQuestion) || pointsPerQuestion <= 0 || pointsPerQuestion > 100) {
    return { ok: false, error: "درجة السؤال لازم تكون أكبر من صفر ولحد 100.", invalidIds: [] };
  }

  const byId = new Map(found.map((row) => [row.id, row]));
  const missing = orderedIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    return {
      ok: false,
      error: `فيه ${missing.length} سؤال مش موجود في البنك دلوقتي. حدّث البحث واختار من جديد.`,
      invalidIds: missing,
    };
  }

  const rows: OwnerQuizQuestionRow[] = [];
  const invalid: string[] = [];
  const figureIds: string[] = [];
  let heldCount = 0;

  orderedIds.forEach((id, index) => {
    const question = byId.get(id) as BankQuestionForOwnerQuiz;
    // بلا فلترة: حذف خيار فاضي قبل الصح كان بيزيح correct_index على
    // خيار تاني. أي خيار ناقص = سؤال غير صالح للبناء.
    const options = Array.isArray(question.options) ? question.options : [];
    const optionsValid = options.every(
      (option): option is string => typeof option === "string" && option.trim().length > 0
    );
    const correct = question.correct_index;
    if (question.has_figure || question.needs_figure) figureIds.push(id);
    if (
      !question.question?.trim() ||
      !optionsValid ||
      options.length < 2 ||
      typeof correct !== "number" ||
      !Number.isInteger(correct) ||
      correct < 0 ||
      correct >= options.length
    ) {
      invalid.push(id);
      return;
    }
    if (!isPublishableStatus(question.answer_status)) heldCount += 1;
    rows.push({
      position: index + 1,
      prompt: question.question.trim(),
      options,
      correct_index: correct,
      points: pointsPerQuestion,
      bank_question_id: id,
      // لقطة شرح/نموذج البنك وقت الحفظ، والرابط بيضل للمعاينة الحية.
      model_answer: question.model_answer?.trim() || null,
      explanation: question.explanation?.trim() || null,
    });
  });

  if (figureIds.length > 0) {
    return {
      ok: false,
      error: `فيه ${figureIds.length} سؤال بصورة/شكل، ودول ما يتحفظوش في اختبار المالك من غير صورتهم. شيلهم وجرّب تاني.`,
      invalidIds: figureIds,
    };
  }
  if (invalid.length > 0) {
    return {
      ok: false,
      error: `فيه ${invalid.length} سؤال اختياراته أو إجابته الصحيحة مش مكتملة، فمش هيتحفظ. شيله من الاختيار.`,
      invalidIds: invalid,
    };
  }

  return { ok: true, rows, totalMarks: rows.length * pointsPerQuestion, heldCount };
}

/** بوابة النشر: كل الأسئلة المرتبطة لازم حالتها قابلة للخدمة. */
export function publishBlockers(
  linked: { bank_question_id: string | null; answer_status: string | null }[]
): string[] {
  const blockers: string[] = [];
  if (linked.length === 0) blockers.push("الاختبار من غير أسئلة، فمش هيتنشر.");
  const unlinked = linked.filter((row) => !row.bank_question_id).length;
  if (unlinked > 0) {
    blockers.push(`فيه ${unlinked} سؤال مش مرتبط بسؤال بنك، فمصدره وحالته مش متأكدين.`);
  }
  const held = linked.filter(
    (row) => row.bank_question_id && !isPublishableStatus(row.answer_status)
  ).length;
  if (held > 0) {
    blockers.push(
      `فيه ${held} سؤال حالته مش قابلة للخدمة (محجوز/غير مؤكد)، فالنشر واقف لحد ما يتشال أو حالته تتغير بترخيص موثق.`
    );
  }
  return blockers;
}

/** هل خطأ قاعدة البيانات معناه إن migration 050 لسه ما اتطبقتش؟ */
export function isMissingOwnerSchemaError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /owner_id|owner_status|published_at|bank_question_id|backup_table_inventory/i.test(message) &&
    /does not exist|not found|schema cache|42703|PGRST204|PGRST202/i.test(message);
}
