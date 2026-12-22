import { findFigureReference } from "../exam-figure-gate";
import { normalizeText } from "./dedup";

/**
 * قواعد تحقق نقية على سؤال مستخرج، قبل ما يتحل أو يتخزّن.
 *
 * نفس فلسفة load-gate.ts: الفحص مش بيصلّح ومش بيحذف، بيقول إيه المشكلة
 * وليه. الفرق إن ده بيشتغل على السؤال المستخرج نفسه (قبل التخزين)، وبوابة
 * التحميل بتفضل خط الدفاع الأخير قبل البنك.
 *
 * ok=false معناها NEEDS_REVIEW بسبب مكتوب، مش رفض صامت ولا حذف.
 */

export type IngestionQuestionType =
  | "mcq"
  | "true_false"
  | "fill_blank"
  | "essay"
  | "short_answer"
  | "problem"
  | "figure"
  | "passage";

export interface ValidatableQuestion {
  question: string;
  type?: IngestionQuestionType | string | null;
  options?: string[] | null;
  /** فهرس الاختيار الصحيح إن وُجد (MCQ/صح-خطأ). */
  correctIndex?: number | null;
  /** نص الإجابة إن وُجد (مقالي/أكمل/مسائل أو نص اختيار). */
  answerText?: string | null;
  figureRef?: string | null;
  passageRef?: string | null;
  /** نص القطعة المشتركة نفسها إن كانت مرفقة مع السؤال. */
  passageText?: string | null;
  /** السؤال معلّم إنه محتاج شكل/صورة. */
  needsFigure?: boolean | null;
}

export interface ValidationIssue {
  code: string;
  /** error يوقف السؤال للمراجعة، warning يتسجل والسؤال يكمّل. */
  severity: "error" | "warning";
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

const CHOICE_TYPES = new Set(["mcq", "figure", "passage"]);

/** إشارات لعنصر مش موجود في نص السؤال نفسه. */
const DANGLING_REFERENCE_PATTERNS: { pattern: RegExp; kind: "figure" | "passage" | "previous" }[] = [
  { pattern: /من\s+الشكل|الشكل\s+(المقابل|المجاور|الموضح|البياني|التالي|الآتي)|في\s+الشكل|كما\s+(بالشكل|في\s+الشكل)|الرسم\s+(المقابل|البياني)|المنحنى\s+المقابل|الجدول\s+(المقابل|المجاور)|في\s+الجدول|الدائرة\s+الموضحة|الصورة\s+(المقابلة|المجاورة|الموضحة|التالية)|في\s+الصورة/, kind: "figure" },
  { pattern: /in\s+the\s+(figure|diagram|table|picture)|as\s+shown\s+(in|below)|figure\s+(below|above)|dans\s+la\s+figure/i, kind: "figure" },
  { pattern: /القطعة\s+(السابقة|التالية|الآتية)|النص\s+(السابق|التالي|الآتي)|من\s+القطعة|في\s+القطعة|اقرأ\s+(القطعة|النص)\s+(ثم|وأجب|واجب)/, kind: "passage" },
  { pattern: /read\s+the\s+(passage|text)\s+(then|and)/i, kind: "passage" },
  { pattern: /مما\s+سبق|فيما\s+سبق|السؤال\s+السابق|المثال\s+السابق|كما\s+سبق/, kind: "previous" },
];

/** معادلة/نص رياضي شكله تالف من الاستخراج. تقريبي عن قصد: بيعلّم للمراجعة. */
function equationProblems(text: string): string[] {
  const problems: string[] = [];
  const open = (text.match(/\(/g) ?? []).length;
  const close = (text.match(/\)/g) ?? []).length;
  if (open !== close) problems.push("أقواس غير متوازنة");
  if (/\\frac(?!\s*\{)/.test(text) || /\\sqrt(?!\s*[\[{])/.test(text)) {
    problems.push("أمر LaTeX ناقص الأقواس");
  }
  if (/\$\$?[^$]*$/.test(text) && (text.match(/\$/g) ?? []).length % 2 === 1) {
    problems.push("علامة $ غير مقفولة");
  }
  // رموز استبدال وفراغات مكان رموز ضاعت في OCR.
  if (/�/.test(text)) problems.push("رموز تالفة (�) من الاستخراج");
  if (/\b(?:undefined|null|NaN)\b/.test(text)) problems.push("قيمة برمجية تسرّبت للنص");
  // عامل حسابي في آخر السطر من غير طرف تاني.
  if (/[+\-×÷=<>]\s*$/.test(text.trim())) problems.push("معادلة بتنتهي بعامل من غير طرف");
  return problems;
}

export function validateQuestion(q: ValidatableQuestion): ValidationResult {
  const issues: ValidationIssue[] = [];
  const err = (code: string, message: string) => issues.push({ code, severity: "error", message });
  const warn = (code: string, message: string) => issues.push({ code, severity: "warning", message });

  const question = (q.question ?? "").trim();
  const type = (q.type ?? "").trim().toLowerCase();
  const options = (q.options ?? []).map((o) => (o ?? "").trim());

  // 1) سؤال فارغ أو قصير لدرجة إنه مش سؤال.
  if (!question) {
    err("empty_question", "نص السؤال فارغ");
    return { ok: false, issues };
  }
  if (normalizeText(question).length < 8) {
    err("question_too_short", `نص السؤال قصير جدًا (${question.length} حرف): «${question}»`);
  }

  // 2) اختيارات ناقصة أو مكررة أو فارغة.
  if (CHOICE_TYPES.has(type) || options.length > 0) {
    const filled = options.filter(Boolean);
    if (type === "mcq" && filled.length < 2) {
      err("options_missing", `سؤال اختيارات عنده ${filled.length} اختيار صالح، محتاج 2 على الأقل`);
    } else if (filled.length === 1) {
      err("options_missing", "اختيار واحد بس موجود، السؤال ناقص اختياراته");
    }
    if (options.some((o) => !o)) {
      err("option_empty", "في اختيار فارغ وسط الاختيارات");
    }
    const seen = new Map<string, number>();
    filled.forEach((o, i) => {
      const key = normalizeText(o);
      if (seen.has(key)) {
        warn("option_duplicate", `الاختيار ${i + 1} مكرر نصيًا مع الاختيار ${(seen.get(key) ?? 0) + 1}`);
      } else seen.set(key, i);
    });
  }
  if (type === "true_false" && options.length > 0 && options.length !== 2) {
    warn("true_false_options", `سؤال صح/خطأ عنده ${options.length} اختيارات، المتوقع 2 أو صفر`);
  }

  // 3) إجابة خارج الاختيارات.
  if (q.correctIndex !== null && q.correctIndex !== undefined) {
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) {
      err(
        "answer_out_of_range",
        `فهرس الإجابة ${q.correctIndex} خارج الاختيارات (${options.length} اختيار)`
      );
    }
  }
  const answerText = (q.answerText ?? "").trim();
  if (answerText && options.length >= 2 && (q.correctIndex === null || q.correctIndex === undefined)) {
    const normalizedAnswer = normalizeText(answerText);
    const matches = options.some((o) => normalizeText(o) === normalizedAnswer);
    // إجابة حرف واحد (أ/ب/c) مش نص اختيار، فمتتحاسبش هنا.
    if (!matches && normalizedAnswer.length > 1) {
      warn("answer_not_in_options", "نص الإجابة مش مطابق لأي اختيار، ومفيش فهرس إجابة يربطها");
    }
  }

  // 4) إشارة لعنصر غير موجود: شكل/جدول/صورة/قطعة/«مما سبق» من غير مربوط.
  const hasFigure = Boolean((q.figureRef ?? "").trim());
  const hasPassage = Boolean((q.passageRef ?? "").trim() || (q.passageText ?? "").trim());
  const figureRefInText = findFigureReference(question);
  if (figureRefInText && !hasFigure) {
    err("figure_reference_without_figure", `السؤال بيشاور على شكل («${figureRefInText}») ومفيش شكل مربوط`);
  }
  if (q.needsFigure === true && !hasFigure) {
    err("needs_figure_without_figure", "السؤال معلّم needsFigure ومفيش شكل مربوط");
  }
  if (type === "figure" && !hasFigure) {
    err("figure_type_without_figure", "نوع السؤال figure ومفيش شكل مربوط");
  }
  for (const { pattern, kind } of DANGLING_REFERENCE_PATTERNS) {
    const match = question.match(pattern);
    if (!match) continue;
    if (kind === "figure" && !hasFigure && !figureRefInText) {
      err("figure_reference_without_figure", `السؤال بيشاور على عنصر («${match[0]}») ومفيش شكل مربوط`);
    }
    if (kind === "passage" && !hasPassage) {
      err("passage_reference_without_passage", `السؤال بيشاور على قطعة («${match[0]}») ومفيش قطعة مربوطة`);
    }
    if (kind === "previous") {
      err("previous_reference", `السؤال بيشاور على ما قبله («${match[0]}»)، والسؤال المستقل مالوش «قبل»`);
    }
  }
  if (type === "passage" && !hasPassage) {
    err("passage_type_without_passage", "نوع السؤال passage ومفيش قطعة مربوطة");
  }

  // 5) معادلات تالفة تقريبيًا.
  for (const problem of equationProblems(question)) {
    err("equation_damaged", `معادلة/نص رياضي مشكوك: ${problem}`);
  }
  options.forEach((o, i) => {
    for (const problem of equationProblems(o)) {
      warn("option_equation_damaged", `الاختيار ${i + 1}: ${problem}`);
    }
  });

  // 6) دمج/فصل مشكوك: سؤالين في صف واحد، أو اختيار اتلزق في نص السؤال.
  const questionMarks = (question.match(/[؟?]/g) ?? []).length;
  if (questionMarks >= 3) {
    warn("possible_merged_questions", `${questionMarks} علامات استفهام في سؤال واحد، احتمال دمج أسئلة`);
  }
  if (/(?:^|\s)(?:أ|ب|ج|د)\s*[-–).:]\s*\S/.test(question) && options.length === 0 && type === "mcq") {
    warn("options_inside_question", "الاختيارات شكلها جوه نص السؤال ومش مفصولة");
  }
  if (/\n\s*(?:\d{1,3}|[٠-٩]{1,3})\s*[-–).:]\s+\S/.test(question)) {
    warn("possible_merged_questions", "في ترقيم سؤال جديد جوه نص السؤال، احتمال دمج");
  }
  if (question.length > 4000) {
    warn("question_very_long", `نص السؤال ${question.length} حرف، احتمال قطعة أو أسئلة مدمجة فيه`);
  }

  return { ok: !issues.some((i) => i.severity === "error"), issues };
}

/** تحقق جماعي مع ربط القطع المشتركة: سؤال قطعة صالح لو قطعته في نفس الدفعة. */
export function validateBatch<T extends ValidatableQuestion>(
  questions: T[]
): ValidationResult[] {
  // مراجع القطع اللي نصها موجود فعلًا في الدفعة (على أي سؤال من أسئلتها).
  const refsWithText = new Set(
    questions
      .filter((q) => (q.passageText ?? "").trim())
      .map((q) => (q.passageRef ?? "").trim())
      .filter(Boolean)
  );
  return questions.map((q) => {
    const ref = (q.passageRef ?? "").trim();
    if ((q.passageText ?? "").trim()) return validateQuestion(q);
    if (ref && refsWithText.has(ref)) {
      // النص مرفق بسؤال تاني على نفس القطعة: الربط سليم.
      return validateQuestion({ ...q, passageText: "قطعة مربوطة في الدفعة" });
    }
    if (ref) {
      // مرجع من غير نص في أي حتة في الدفعة = إشارة لعنصر غير موجود.
      return validateQuestion({ ...q, passageRef: null });
    }
    return validateQuestion(q);
  });
}
