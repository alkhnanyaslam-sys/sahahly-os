/**
 * بناء ورقة امتحان من بنك الأسئلة.
 *
 * الفكرة (قرار المالك): الورقة بتتجمّع من أسئلة موجودة في البنك، مش بتتولّد.
 * المدرس بيختار المادة والدرس وعدد الأسئلة والدرجة الكلية، والبنك بيدي
 * أسئلة حقيقية. لو البنك مش كفاية، الورقة **بتقول كده** ومبتكمّلش بالتوليد:
 * درس فيه 3 أسئلة وطالب طالب 10، الجواب 3 مش 10.
 *
 * القواعد المتفق عليها:
 *  - مفيش سؤال يتكرر جوه نفس الورقة.
 *  - الدرجة الكلية لازم تتحقق بأسئلة حقيقية، مش بتقريب.
 *  - سؤال مالوش إجابة موثوقة (official/derived) ميدخلش ورقة مطبوعة.
 *  - سؤال فيه شكل مش بنقدر نعيد رسمه ميدخلش إلا لو المدرس سمح.
 */

export interface BankQuestion {
  answer_confirmed?: boolean | null;
  row_state?: string | null;
  carries_question?: boolean | null;
  duplicate_group?: string | null;
  preferred?: boolean | null;
  id: string;
  subject: string;
  lesson_key: string | null;
  topic: string | null;
  stage: string | null;
  level: string | null;
  /** تقييم الصعوبة (هجرة 074). null = لسه من غير تقييم. */
  difficulty?: string | null;
  format: string;
  question: string;
  options: unknown;
  correct_index: number | null;
  model_answer: string | null;
  explanation: string | null;
  /** من كتب الشرح: printed_explanation من الكتاب، ai_explanation من عندنا. */
  explanation_source?: string | null;
  /** الخيارات اللي بتتحسب صح في صف اختياراته متطابقة نصًا. null = خيار واحد. */
  accepted_indices?: number[] | null;
  marks: number | null;
  has_figure: boolean;
  /** العلامة اللي بتقول إن السؤال محتاج رسم - وهي الحكم في isPrintable. */
  needs_figure?: boolean | null;
  /** أشكال مقصوصة من صفحة المصدر: [{ path, page, w, h, sha256 }]. */
  figures?: unknown;
  /** القطعة اللي السؤال بيقرأ فيها، لو السؤال لغة. */
  passage_id?: string | null;
  answer_status: string;
  source: string | null;
  updated_by?: string | null;
  source_url: string | null;
  source_page: number | null;
}

import {
  graduatedOrder,
  mixReportFor,
  normalizeBand,
  selectMix,
  type DifficultyBand,
  type MixReport,
} from "@/lib/quiz-mix-core";
import { canonicalSubject } from "@/config/subjects";

export interface PaperRequest {
  subject: string;
  lessonKey?: string | null;
  /** مفاتيح جزئيات متعددة مدمجة؛ أي صف براها ما يدخلش الورقة. */
  lessonKeys?: string[];
  /** موضوعات جزئيات مدمجة لما التصنيف في topic لا lesson_key. */
  topics?: string[];
  format?: string | null;
  count: number;
  totalMarks: number;
  /** الأسئلة اللي فيها شكل: مفتوحة افتراضيًا، والمدرس يقدر يقفلها. */
  allowFigures?: boolean;
  /** إجابات رسمية من الوزارة بس. */
  officialOnly?: boolean;
  /** صاحب الورقة: أسئلته هو المحجوزة للمراجعة تدخل ورقته هو بس. */
  teacherId?: string | null;
  /**
   * مستوى الصعوبة اللي المدرس اختاره (قرار إسلام 28 ديسمبر 2026).
   * غيابه = «الكل» بلا حصص نطاق، بس نسبة الصور ٢٥٪ لسه عقد طول ما
   * الأشكال مسموحة. التوزيع المتدرج ومعاييره في quiz-mix-core.
   */
  difficulty?: DifficultyBand | null;
}

/** سؤال مدرس محجوز للمراجعة يخصّ المدرس ده بعينه؟ */
export function isOwnHeldTeacherQuestion(
  row: { answer_status?: string | null; source?: string | null; updated_by?: string | null },
  teacherId: string | null | undefined
): boolean {
  return Boolean(
    teacherId &&
      row.answer_status === "held" &&
      row.source === "teacher_entry" &&
      row.updated_by === `teacher:${teacherId}`
  );
}

export interface PaperShortfall {
  /** كام سؤال ناقص عن المطلوب. */
  missingQuestions: number;
  /** كام درجة ناقصة عن المطلوب. */
  missingMarks: number;
  /** جملة واحدة تتحط للمدرس زي ما هي. */
  message: string;
}

export interface PaperResult {
  questions: BankQuestion[];
  count: number;
  totalMarks: number;
  shortfall: PaperShortfall | null;
  /** أسئلة اتشافت واترفضت، وليه — للتشخيص وللمدرس. */
  skipped: { id: string; reason: string }[];
  /** خلط الورقة الفعلي: صور/مستوى، محسوب من اللي اتختار فعلًا. */
  mix: MixReport;
}


/**
 * هل النسخة الرياضية للاختيار بتقول نفس كلام الاختيار؟
 *
 * الورقة بتطبع options_latex بدل النص لو موجود، عشان الرموز العلمية بتتقلب في
 * السطر العربي. بس ده بيخلي أي نسخة ناقصة تمسح الجزء اللي اتساب: اختيار
 * «[Ar] / عامل حفاز في طريقة التلامس» اتحوّل لـ«[Ar]»، واختيار تاني في نفس
 * السؤال بقى «[Ar]» برضه — اختيارين بيتطبعوا زي بعض والطالب مش عارف يفرّق.
 *
 * الشرط هنا: كل كلمة عربية في النص الأصلي لازم تكون موجودة في النسخة
 * الرياضية. النسبة بتترجع معاها للتشخيص بس، مش شرط: 10⁻¹⁴ → 10^{-14} نسبة
 * قريبة من 1، و«[Ar]» قصيرة جدًا فبتطلع للناس تشوفها.
 */
export function latexFaithful(option: string, latex: string): { ok: boolean; ratio: number; missing: string[] } {
  const original = String(option ?? "");
  const candidate = String(latex ?? "");
  const words = original.match(/[\u0600-\u06FF]+/g) ?? [];
  const missing = words.filter((word) => !candidate.includes(word));
  const ratio = original.length > 0 ? candidate.length / original.length : 1;
  return { ok: missing.length === 0, ratio, missing };
}

/** السؤال يصلح للطباعة؟ لازم إجابة موثوقة. */
/**
 * كلمات بتقول إن السؤال محتاج رسم. القايمة دي مش بديل عن مراجعة الصفحة: فيه
 * أسئلة بتشاور على شكل من غير ما تسميه (زي سؤال محوّل فيه «10 Vb» في الرسم
 * ومفيش كلمة «الشكل» في النص)، ودي مبتتلقاش بالكلام خالص.
 */
const FIGURE_WORDS = [
  "الشكل المقابل", "في الشكل", "كما بالشكل", "كما في الشكل", "بالشكل",
  "الشكل التالي", "الشكل المجاور", "الشكل البياني", "الرسم البياني", "بالرسم",
  "الرسم المقابل", "الشكل الموضح", "الشكل المرفق", "الشكل الذي أمامك",
  "ادرس الخريطة", "ادرس الجدول", "الجدول المقابل", "الجدول التالي",
  // لغات الورقة التانية: البنك فيه فرنسي وألماني وإيطالي وإسباني وصيني، وقايمة
  // عربية-إنجليزية بس كانت بتسيب سؤال فرنسي بيقول «figure ci-contre» يطبع من
  // غير رسمه. العبارات كاملة مش الكلمة المجردة: «configuration» فيها «figur»،
  // فاختبار «figure» وحدها بيوقف أسئلة كيمياء سليمة.
  "figure ci-contre", "figure ci-dessous", "figure suivante", "la figure",
  "le schéma", "schéma ci", "sur le schéma", "d'après la figure",
  "abbildung", "schaubild", "siehe bild",
  "in figura", "figura seguente", "la figura",
  "en la figura", "figura adjunta", "siguiente figura",
  "na figura", "figura a seguir",
  "如下图", "图中", "下图", "如图",
  // «الشكلين» و«الأشكال»: إشارة للرسم بصيغة المثنى والجمع، مش بالكلمة المفردة
  // اللي في القايمة. نفس الخرم اللي عدّى «الشكل (1)».
  "الشكلين", "الأشكال", "الشكلان",
  // إنجليزي: رقم بعد إشارة، أو إشارة عامة للرسم تحت/فوق النص
  "figure (", "fig.", "fig (", "the graph", "graph below", "graph above",
  "diagram below", "diagram above", "shown below", "shown above", "figure below",
  "figure above",
];

/**
 * «الشكل (1)» و«والشكل (٢)»: الشكل برقم قوسين. القايمة اللي فوق فيها «في الشكل»
 * و«بالشكل» و«الشكل التالي»، ومفيش فيها الشكل اللي جاي بعده رقم، فصف بيقول
 * «الشكل (1) يمثل بيانيًا... والشكل (2) يمثل...» كان بيعدّي الشبكة ويتطبع من غير
 * رسمه. اتشاف بعينه على ورقة مطبوعة من الموقع 20 ديسمبر 2025، مش بالقراءة في
 * الكود: الورقة كانت بتقول للطالب بص على رسمين مش موجودين.
 */
const FIGURE_NUMBERED = /الشكل\s*\(?\s*[0-9\u0661-\u0669]|fig(?:ure)?\s*\(?\s*[0-9]/i;

export function isPrintable(row: BankQuestion, allowFigures: boolean, teacherId?: string | null): { ok: boolean; reason?: string } {
  // السؤال اللي محتاج شكل: يتطبع بالشكل المقصوص من صفحة المصدر. ولو مفيش
  // شكل مرفوع، ميتطبعش خالص — سؤال من غير رسمه مش سؤال، والسبب بيتقال بالنص.
  const figureCount = Array.isArray(row.figures) ? row.figures.length : 0;
  // العلامة هي الحكم، مش النص. needs_figure معناها إن السؤال محتاج رسم، ومفيش
  // رسم مرفوع = ميتطبعش. قايمة الكلمات اللي تحت بقت احتياطي للحالات اللي
  // العلامة فيها ناقصة، مش الاختبار الأساسي: كل صياغة جديدة («يوضح الشكل»،
  // «من الشكل:») كانت بتفتح خرقة جديدة، و٢٨ صف كان بيتسلّم للطالب بلا شكله
  // لأن نصه مش في القايمة. الاختبار على الخاصية، مش على المثال.
  const needsFigure = row.needs_figure === true;
  if (needsFigure && figureCount === 0) {
    return { ok: false, reason: "السؤال محتاج شكل ومفيش شكل مقصوص مرفوع معاه" };
  }
  // شبكة أمان للنص: لو السؤال نفسه بيشاور على شكل أو جدول أو خريطة ومفيش صورة
  // مرفوعة، ميتطبعش حتى لو علامة has_figure ناقصة. العلامة جاية من مسار
  // الاستخراج، ومسار الاستخراج بيغلط؛ النص مش بيغلط.
  const namesAFigure = FIGURE_WORDS.some((word) => (row.question ?? "").includes(word))
    || FIGURE_NUMBERED.test(row.question ?? "");
  if (namesAFigure && figureCount === 0) {
    return { ok: false, reason: "السؤال بيشاور على شكل ومفيش شكل مقصوص مرفوع معاه" };
  }
  if (row.has_figure && figureCount === 0) {
    return { ok: false, reason: "السؤال محتاج شكل ومفيش شكل مقصوص مرفوع معاه" };
  }
  // نفس القاعدة على القطعة: سؤال بيقول «استخرج من القطعة» ومفيش قطعة مربوطة
  // بيه بيتطبع كسؤال بيشاور على حاجة مش موجودة، والطالب مش هيعرف إن ده غلطنا.
  // الحالة دي مش نظرية: ٨ أسئلة في الوحدة الثالثة كانت كده لحد ٢٠ ديسمبر،
  // والفحص اللي كان موجود بيسأل عن الـid اليتيم بس، والـid الغايب بيعدّي كل فحص.
  const PASSAGE_WORDS = [
    "من القطعة", "القطعة السابقة", "القطعة التالية", "القطعة أعلاه", "القطعة أدناه",
    "من النص", "النص السابق", "النص التالي", "حسب القطعة", "وفقًا للقطعة",
    "استخرج من القطعة", "من خلال القطعة", "من خلال النص",
    "according to the passage", "from the passage", "the passage above", "the text above",
    "according to the text", "from the text",
  ];
  const questionText = (row.question ?? "").toLowerCase();
  // «القطعة» في العربي معناها قطعة نص، ومعناها كمان جزء من حاجة: «القطعة
  // العضلية» في الأحياء قطعة نسيج مش قطعة قراءة. الفحص الأول اللي كتبته كان
  // بيوقف سؤال أحياء واحد على الكلمة دي بالظبط، فالاستثناء مكتوب صريح بدل
  // ما القايمة تفضل غامضة.
  const NOT_A_PASSAGE = ["القطعة العضلية", "القطعة العظمية", "قطع عضلية"];
  const refersToTissue = NOT_A_PASSAGE.some((word) => questionText.includes(word));
  const namesAPassage = !refersToTissue
    && PASSAGE_WORDS.some((word) => questionText.includes(word.toLowerCase()));
  const linkedPassage = (row as unknown as { passage_id?: string | null }).passage_id;
  if (namesAPassage && !linkedPassage) {
    return { ok: false, reason: "السؤال بيطلب حاجة من قطعة ومفيش قطعة مربوطة بيه" };
  }

  // نفس المنطق في اتجاه المدرس: اللي بيحدد إن فيه شكل هو وجود الشكل نفسه،
  // مش العلامة. صف عنده شكل مرفوع ومدرس مش سامح بالشكل = ميتطبعش.
  if (figureCount > 0 && !allowFigures) {
    return { ok: false, reason: "فيه شكل والمدرس مش سامح بالأسئلة اللي فيها شكل" };
  }
  if (
    row.answer_status !== "official" &&
    row.answer_status !== "derived" &&
    row.answer_status !== "published_third_party" &&
    !isOwnHeldTeacherQuestion(row, teacherId)
  ) {
    return { ok: false, reason: "إجابته مش موثوقة" };
  }

  // بوابة الإجابة المؤكدة: صف اتأكد إن حرف مفتاحه غلط أو مش متأكد منه مبيطبعش
  // بإجابة معروضة. الغياب = true، لأن الصفوف القديمة اتأكدت بمسار تاني.
  if ((row as unknown as { answer_confirmed?: boolean | null }).answer_confirmed === false) {
    return { ok: false, reason: "الإجابة مش مؤكدة" };
  }
  // حالة الصف: ready بيطبع، waiting_confirmation بيستنى، rejected بره خالص —
  // الستة دول الكتاب نفسه كسرهم، مش سؤال مستني حد.
  const rowState = (row as unknown as { row_state?: string | null }).row_state;
  if (rowState && rowState !== "ready") {
    return { ok: false, reason: rowState === "rejected" ? "سؤال مرفوض" : "مستني تأكيد الإجابة" };
  }
  if (!row.question || !row.question.trim()) return { ok: false, reason: "نص السؤال فاضي" };
  // السؤال بأجزاء بيحمل إجابته في الأجزاء، وحقول الإجابة الواحدة بتاعته فاضية
  // بقرار الشكل — فطلب إجابة واحدة منه كان بيرفض كل سؤال من النوع ده.
  const hasParts = Array.isArray((row as unknown as { parts?: unknown[] }).parts)
    && ((row as unknown as { parts: unknown[] }).parts.length > 0);
  if (!hasParts && (!row.model_answer || !row.model_answer.trim())) {
    return { ok: false, reason: "مفيش إجابة مكتوبة" };
  }
  // السؤال بأجزاء: كل جزء لازم يكون له إجابة، والأب مش بيحمل إجابة واحدة.
  // سؤال بأجزاء ومعه إجابة واحدة معناه إن حد كتب فوق حد، وده مش بيتطبع.
  const parts = Array.isArray((row as unknown as { parts?: unknown[] }).parts)
    ? ((row as unknown as { parts: { answer?: string | null }[] }).parts)
    : null;
  if (parts && parts.length > 0) {
    const missing = parts.filter((part) => !String(part?.answer ?? "").trim()).length;
    if (missing > 0) {
      return { ok: false, reason: `${missing} جزء من السؤال من غير إجابة` };
    }
    if (String(row.model_answer ?? "").trim()) {
      return { ok: false, reason: "سؤال بأجزاء ومعه إجابة واحدة — البيانات متضاربة" };
    }
  }
  // سؤال اختيار من متعدد بأقل من 4 اختيارات بيبان للمدرس كأنه غلط، ومهما
  // كان السبب (OCR ضيّع اختيار، أو خيار اتشال) مينفعش يتطبع.
  if (row.format === "mcq") {
    const options = Array.isArray(row.options) ? row.options : [];
    if (options.length < 4) return { ok: false, reason: "اختيارات ناقصة (أقل من 4)" };
    // الرموز العلمية في الاختيارات بتتقلب في السطر العربي: «6.84×10^-5» بتتطبع
    // «5−^10×6.84»، والطالب بيقراها غلط ومش عارف إن الموقع هو اللي بوّظها.
    // فاختيار فيه رموز من غير نسخة LaTeX ميتطبعش. الورقة الأقل الصح أحسن من
    // ورقة فيها اختيار بيكذب.
    const NOTATION = /[\^×÷√]|[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207b\u207a]|10\s*-/;
    // الفحص لكل اختيار لوحده، مش للقايمة كلها: صف فيه اختيار واحد بLaTeX
    // وتلاتة برموز بايظة لازم يتوقف، مش يعدّي لأن فيه «نسخة LaTeX» موجودة.
    const latexOptions = Array.isArray((row as unknown as { options_latex?: unknown[] }).options_latex)
      ? ((row as unknown as { options_latex: unknown[] }).options_latex)
      : [];
    const brokenIndex = options.findIndex((option, index) => {
      if (typeof option !== "string" || !NOTATION.test(option)) return false;
      const latex = latexOptions[index];
      return !(typeof latex === "string" && latex.trim().length > 0);
    });
    if (brokenIndex >= 0) {
      return { ok: false, reason: `الاختيار رقم ${brokenIndex + 1} فيه رموز علمية ومفيش نسخة LaTeX ليه` };
    }
    // النسخة الرياضية الموجودة بس اللي ضيّعت كلام من الاختيار: مش بديل، ده
    // اختيار تاني. بيتوقف لحد ما يتكتب كامل، لأن طبعه بيعلم الطالب غلط.
    const lostWordsIndex = options.findIndex((option, index) => {
      const latex = latexOptions[index];
      if (typeof option !== "string" || typeof latex !== "string" || !latex.trim()) return false;
      return !latexFaithful(option, latex).ok;
    });
    if (lostWordsIndex >= 0) {
      return {
        ok: false,
        reason: `الاختيار رقم ${lostWordsIndex + 1}: النسخة الرياضية ضيّعت كلام من الاختيار`,
      };
    }
  }
  return { ok: true };
}

/**
 * الاختيار نفسه: دالة نقية على صفوف البنك، عشان تتختبر من غير قاعدة بيانات.
 * بتاخد أسئلة مرتّبة بأي ترتيب، وبترجع ورقة مكتملة أو نقص موضّح.
 */
export function selectPaper(
  rows: BankQuestion[],
  request: PaperRequest
): PaperResult {
  const allowFigures = request.allowFigures === true;
  const skipped: { id: string; reason: string }[] = [];
  const usable: BankQuestion[] = [];

  const wantedKeys = request.lessonKeys && request.lessonKeys.length > 0
    ? request.lessonKeys
    : request.lessonKey
      ? [request.lessonKey]
      : [];
  for (const row of rows) {
    // دفاع أخير جوه الاختيار نفسه: صف مادة تانية أو جزئية بره
    // المختار ما يدخلش الورقة حتى لو البركة جابته بالغلط.
    if (canonicalSubject(row.subject ?? "") !== canonicalSubject(request.subject)) {
      skipped.push({ id: row.id, reason: "مادة مختلفة عن مادة المدرس" });
      continue;
    }
    const wantedTopics = request.topics ?? [];
    if (
      (wantedKeys.length > 0 || wantedTopics.length > 0) &&
      !wantedKeys.includes(row.lesson_key ?? "") &&
      !wantedTopics.includes((row.topic ?? "").trim())
    ) {
      skipped.push({ id: row.id, reason: "جزئية مختلفة عن المطلوبة" });
      continue;
    }
    const verdict = isPrintable(row, allowFigures, request.teacherId);
    if (!verdict.ok) {
      skipped.push({ id: row.id, reason: verdict.reason ?? "مش صالح" });
      continue;
    }
    // المدرس طلب رسمي من الوزارة بس: الإجابة المستخرجة متدخلش الورقة.
    if (request.officialOnly === true && row.answer_status !== "official") {
      skipped.push({ id: row.id, reason: "إجابتها مش رسمية" });
      continue;
    }
    usable.push(row);
  }

  // مفيش تكرار: كل id مرة واحدة، ولو البنك فيه نفس النص مرتين بناخد واحد.
  const seenText = new Set<string>();
  const unique: BankQuestion[] = [];
  for (const row of usable) {
    const key = row.question.trim().replace(/\s+/g, " ");
    if (seenText.has(key)) continue;
    seenText.add(key);
    unique.push(row);
  }

  // ترتيب الأفضلية بالخلط: حصص المستوى المختار و٢٥٪ صور بتتقدّم على
  // الباقي، واختيار الدرجات تحت بيمشي على الترتيب ده فبياخد الخلط
  // الأول وبيكمّل من الاحتياطي لو الدرجات زنقت. الصورة = شكل مرفوع
  // فعلًا، والمدرس قافل الأشكال = هدف صور صفر بلا نقص متقال.
  const classify = (row: BankQuestion) => ({
    row,
    band: normalizeBand(row.difficulty, row.level),
    hasImage: Array.isArray(row.figures) && row.figures.length > 0,
  });
  const imageRatio = allowFigures ? undefined : 0;
  const preference = selectMix(unique.map(classify), {
    count: request.count,
    level: request.difficulty ?? null,
    imageRatio,
  }).picked;
  const preferredIds = new Set(preference.map((item) => item.row.id));
  const ordered = [
    ...preference.map((item) => item.row),
    ...unique.filter((row) => !preferredIds.has(row.id)),
  ];

  // اختيار الأسئلة: بنجرّب استراتيجيتين وناخد الأحسن، عشان الحجز اللي بيحمي
  // عدد الأسئلة ميقفلش الورقة لما البنك كله درجاته أعلى من المتوسط.
  //  - "reserve": بترفض الصف اللي بيسدّ الطريق على الأسئلة الباقية (10 أسئلة
  //    بـ10 درجات من صفوف درجة ودرجتين).
  //  - "plain": بتاخد بأي ترتيب لحد الدرجة الكلية (لما الحجز مستحيل أصلًا).
  const pick = (reserve: boolean) => {
    const chosen: BankQuestion[] = [];
    let total = 0;
    for (const row of ordered) {
      if (chosen.length >= request.count && total >= request.totalMarks) break;
      const rowMarks = row.marks ?? 1;
      if (total + rowMarks > request.totalMarks && chosen.length > 0) continue;
      if (reserve && chosen.length > 0) {
        const remainingQuestions = request.count - chosen.length - 1;
        if (total + rowMarks + remainingQuestions > request.totalMarks) continue;
      }
      chosen.push(row);
      total += rowMarks;
    }
    return { chosen, total };
  };

  const reserving = pick(true);
  const plain = pick(false);
  const better =
    reserving.chosen.length >= plain.chosen.length ? reserving : plain;
  const picked = better.chosen;
  let marks = better.total;

  const missingQuestions = Math.max(0, request.count - picked.length);
  const missingMarks = Math.max(0, request.totalMarks - marks);

  let shortfall: PaperShortfall | null = null;
  if (missingQuestions > 0 || missingMarks > 0) {
    const parts: string[] = [];
    if (missingQuestions > 0) parts.push(`${missingQuestions} سؤال`);
    if (missingMarks > 0) parts.push(`${missingMarks} درجة`);
    shortfall = {
      missingQuestions,
      missingMarks,
      message: `البنك مفيهوش غير ${picked.length} سؤال من ${request.count} في الدرس ده (${marks} من ${request.totalMarks} درجة). ناقص ${parts.join(" و")} — نضيف أسئلة للبنك بدل ما نألّفها.`,
    };
  }

  // ترتيب الورقة متدرج الصعوبة لما المدرس اختار مستوى: من الأسهل
  // للأصعب. «الكل» بيضل بترتيب الاختيار العشوائي زي ما كان.
  const finalQuestions = request.difficulty
    ? graduatedOrder(picked.map(classify)).map((item) => item.row)
    : picked;
  const mix = mixReportFor(finalQuestions.map(classify), {
    level: request.difficulty ?? null,
    requested: request.count,
    imageRatio,
  });
  return { questions: finalQuestions, count: finalQuestions.length, totalMarks: marks, shortfall, skipped, mix };
}
