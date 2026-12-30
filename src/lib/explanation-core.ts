/**
 * معالجة كودية لنقص التفسير في البنك (تدقيق ٣٠ ديسمبر ٢٠٢٦).
 *
 * التدقيق لقى ٤٣٬٥٩٩ سؤالًا جاهزًا للطالب تفسيره فارغ (٦٩١) أو قصير
 * أقل من ٣٠ حرفًا (٤١٬٣٢١) أو عام مكرر (١٬٥٨٧)، وعيّنة فيها تفسير
 * يذكر حرف إجابة مخالف لـcorrect_index. قرار المالك: معالجة الكود
 * من غير لمس بيانات البنك. فالطالب اللي يغلط لازم يشوف دايمًا:
 * اختياره أحمر، والصح أخضر، وتفسيرًا غير فارغ — حتى لو صف البنك
 * نفسه ناقص. القواعد هنا:
 *
 * 1. تفسير كافٍ (≥٣٠ حرفًا، مش عام، وحرفه مطابق) يتعرض زي ما هو.
 * 2. قصير/عام: يفضل زي ما هو (ممكن يكون قاعدة صحيحة مختصرة) ويتزود
 *    عليه سطر يربطه بالإجابة الصحيحة وموضوع السؤال.
 * 3. فارغ أو حرف مخالف: ما يتعرضش النص المخالف أبدًا؛ بيتبني بديل
 *    صادق من الإجابة الصحيحة نفسها وموضوع السؤال، من غير اختراع
 *    سبب مش متأكدين منه.
 * 4. السؤال المكتوب: نموذج الإجابة هو التفسير لو مفيش شرح.
 *
 * الدالة نقية وقابلة للاختبار، وبتتستخدم في كل سطح: كويز، جولة
 * امتحان، تقييم مدرس بعد الاعتماد، تدريب وزارة، بنك، وأخطائي.
 */

export type ExplanationQuality = "adequate" | "augmented" | "fallback" | "dropped_mismatch";

export interface BuiltExplanation {
  text: string;
  quality: ExplanationQuality;
}

export interface ExplanationInput {
  explanation?: string | null;
  modelAnswer?: string | null;
  options?: readonly string[] | null;
  correctIndex?: number | null;
  chosenIndex?: number | null;
  topic?: string | null;
  subject?: string | null;
  /** mcq افتراضيًا؛ أي قيمة تانية = سؤال مكتوب. */
  format?: string | null;
}

/** حد «قصير» في التدقيق: أقل من ٣٠ حرفًا بعد trim. */
export const MIN_ADEQUATE_EXPLANATION_CHARS = 30;

const GENERIC_EXPLANATIONS = new Set([
  "ترجمة دقيقة",
  "شرط مختلط",
  "الإجابة الصحيحة",
  "هذا هو الصحيح",
  "هذه هي الإجابة الصحيحة",
  "الاختيار الصحيح",
  "إجابة صحيحة",
  "صح",
  "خطأ",
  "the correct answer",
  "correct answer",
  "correct",
]);

function normalizeForCompare(text: string): string {
  return text
    .trim()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[.!؟?،؛:«»"']/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function isGenericExplanation(text: string | null | undefined): boolean {
  const normalized = normalizeForCompare(text ?? "");
  return normalized.length > 0 && GENERIC_EXPLANATIONS.has(normalized);
}

export function isAdequateExplanation(text: string | null | undefined): boolean {
  const trimmed = (text ?? "").trim();
  return trimmed.length >= MIN_ADEQUATE_EXPLANATION_CHARS && !isGenericExplanation(trimmed);
}

const ARABIC_LETTER_INDEX: Record<string, number> = {
  "أ": 0,
  "ب": 1,
  "ج": 2,
  "د": 3,
  "هـ": 4,
  "و": 5,
};

/**
 * حرف الإجابة اللي التفسير بيعلنه صراحة، لو أعلن واحد.
 * بنمسك بس صيغ الإعلان («الإجابة هي ب»، «الاختيار الصحيح ج») مش أي
 * ذكر لحرف في سياق رفض اختيار غلط.
 */
export function declaredAnswerIndex(text: string | null | undefined): number | null {
  const value = text ?? "";
  const arabic =
    value.match(
      /(?:الإجابة|الاختيار|البديل|الحل)\s*(?:الصحيح(?:ة)?)?\s*(?:هي|هو|:|=)?\s*[\(«"']?\s*(هـ|[أبجدو])(?=[\s\)»"'.،:؛]|$)/
    ) ??
    value.match(/(?:^|[\s،؛:.])هي\s*[\(«"']?\s*(هـ|[أبجدو])(?=[\s\)»"'.،:؛]|$)/);
  if (arabic) return ARABIC_LETTER_INDEX[arabic[1]] ?? null;
  const english = value.match(
    /(?:correct answer|answer is|correct option|option)\s*(?:is|:|=)?\s*\(?([A-F])\b/i
  );
  if (english) return english[1].toUpperCase().charCodeAt(0) - 65;
  return null;
}

/** التفسير بيعلن حرف إجابة غير الصحيحة فعليًا؟ */
export function explanationLetterMismatch(
  text: string | null | undefined,
  correctIndex: number | null | undefined
): boolean {
  if (typeof correctIndex !== "number") return false;
  const declared = declaredAnswerIndex(text);
  return declared !== null && declared !== correctIndex;
}

function correctOptionText(input: ExplanationInput): string {
  const options = input.options ?? [];
  if (typeof input.correctIndex === "number" && options[input.correctIndex]) {
    return options[input.correctIndex].trim();
  }
  return (input.modelAnswer ?? "").trim();
}

function fallbackText(input: ExplanationInput): string {
  const correct = correctOptionText(input);
  const topic = (input.topic ?? "").trim();
  const subject = (input.subject ?? "").trim();
  const chosen =
    typeof input.chosenIndex === "number" &&
    typeof input.correctIndex === "number" &&
    input.chosenIndex !== input.correctIndex
      ? (input.options?.[input.chosenIndex] ?? "").trim()
      : "";
  const parts: string[] = [];
  if (correct) parts.push(`الإجابة الصحيحة هي «${correct}».`);
  if (chosen) parts.push(`اختيارك «${chosen}» مش مطابق لمعطيات السؤال.`);
  if (topic) {
    parts.push(`راجع قاعدة «${topic}» وقارن معطيات السؤال بكل اختيار؛ الاختيار الصحيح هو المطابق لها.`);
  } else if (subject) {
    parts.push(`راجع درس السؤال ده في ${subject} وقارن معطياته بكل اختيار؛ الاختيار الصحيح هو المطابق لها.`);
  } else {
    parts.push("قارن معطيات السؤال بكل اختيار؛ الاختيار الصحيح هو المطابق لها.");
  }
  return parts.join(" ");
}

/**
 * التفسير اللي يتعرض للطالب بعد الإجابة/التسليم/الاعتماد.
 * دايمًا غير فارغ لسؤال له إجابة صحيحة معروفة.
 */
export function buildExplanation(input: ExplanationInput): BuiltExplanation {
  const stored = (input.explanation ?? "").trim();
  const model = (input.modelAnswer ?? "").trim();
  const isMcq = !input.format || input.format === "mcq";

  if (stored && explanationLetterMismatch(stored, input.correctIndex)) {
    // حرف مخالف = تفسير ممكن يضلّل الطالب؛ ما يتعرضش ولا يتزوّد عليه.
    return { text: fallbackText(input), quality: "dropped_mismatch" };
  }

  if (isAdequateExplanation(stored)) {
    return { text: stored, quality: "adequate" };
  }

  if (!isMcq) {
    if (model) {
      return stored && stored !== model
        ? { text: `${stored}\n${model}`, quality: "augmented" }
        : { text: model, quality: stored ? "augmented" : "fallback" };
    }
    if (stored) return { text: stored, quality: "augmented" };
    return {
      text: "قارن إجابتك بنموذج الإجابة نقطة نقطة، وعلّم النقاط اللي فاتتك عشان ترجع لك في المراجعة.",
      quality: "fallback",
    };
  }

  if (stored) {
    // قصير/عام: النص الأصلي ممكن يكون قاعدة صحيحة مختصرة، فبيفضل
    // ويتزود عليه الربط بالإجابة الصحيحة بدل ما يتشال.
    const correct = correctOptionText(input);
    const topic = (input.topic ?? "").trim();
    const suffix = correct
      ? `الإجابة الصحيحة هي «${correct}»${topic ? `، وده تطبيق قاعدة «${topic}» على معطيات السؤال` : ""}.`
      : "";
    return {
      text: suffix && !stored.includes(correct) ? `${stored} ${suffix}` : stored,
      quality: "augmented",
    };
  }

  // مفيش شرح مخزّن: نموذج إجابة أطول من مجرد نص الاختيار يصلح شرحًا.
  const correct = correctOptionText(input);
  if (model && model !== correct && isAdequateExplanation(model) && !explanationLetterMismatch(model, input.correctIndex)) {
    return { text: model, quality: "fallback" };
  }
  return { text: fallbackText(input), quality: "fallback" };
}
