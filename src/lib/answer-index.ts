/**
 * من أي خيار تتقرا الإجابة الصح.
 *
 * قرار صاحب المنصة (21 ديسمبر، 2:27 ص): «ابنيها، وبتسبق فحص الشكل». السبب:
 * الصفوف بتتسرّب بمصفوفة اختيارات متبدّلة (٣٤٪ من كتاب الفيزياء)، والتطبيق
 * بيعتمد على correct_index المخزّن وبيعرض الاختيارات بترتيبها المخزّن، فالصف
 * المتبدّل بيصحّح على الخيار الغلط. ده أسوأ عطل في المنصة: الطالب بيخسر درجة
 * على سؤال حلّه صح.
 *
 * القاعدة: نص الإجابة هو اللي بيحدد الخيار، مش الرقم. والنص بيتقارن بعد
 * تطبيع كامل - المسافات بتتشال خالص (الاستخراج بيحط مسافة جوه الكلمة)،
 * والتشكيل بيتشال، والأرقام العربية بتتحول لاتيني، والأس المطبوع بيتحوّل.
 *
 * والرجوع الآمن: لو مفيش خيار واحد بيطابق، أو أكتر من خيار بيطابق، بنرجع
 * للرقم المخزّن وبنسجّل الحالة. ممنوع نختار بين اتنين بالتخمين - الصف اللي
 * خيارين بيطابقوا فيه صف إحنا مش فاهمينه، وده بيتسجل مش بيتحل.
 */

export type IndexSource = "text" | "stored" | "fallback_none" | "fallback_multi";

export interface ResolvedIndex {
  index: number | null;
  source: IndexSource;
  /** الخيارات اللي طابقت نص الإجابة، للتسجيل. */
  matches: number[];
}

const DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;
const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁻": "-", "⁺": "+",
};

/** تطبيع للمقارنة: كل اللي بيفرق بين نصين معناهم واحد بيتشال. */
export function normaliseAnswerText(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  text = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  text = text.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  text = text.replace(DIACRITICS, "");
  text = text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (s) => SUPERSCRIPTS[s] ?? s);
  text = text.replace(/[−–—]/g, "-");
  text = text.replace(/[؛]/g, ",");
  text = text.replace(/\s+/g, "");
  return text.toLowerCase();
}


const NUMERIC = /^[0-9]+(?:[.,/][0-9]+)*$/;

/**
 * الاحتواء لازم يكون على حدود الرقم، مش على الحروف.
 *
 * «١٠» موجودة جوه «١٠٠» كنص، ومش موجودة كقيمة. البحث النصّي الخام كان بيخلي
 * ٧١٩ صف «أكتر من خيار بيطابق»، أغلبهم بسبب ده. القاعدة: لو النص الأقصر رقم
 * خالص، مايتقبلش غير لو اللي حواليه في النص الأطول مش أرقام.
 */
function containsAligned(longer: string, shorter: string): boolean {
  if (!shorter) return false;
  const at = longer.indexOf(shorter);
  if (at < 0) return false;
  if (!NUMERIC.test(shorter)) return true;
  const before = at > 0 ? longer[at - 1] : "";
  const after = at + shorter.length < longer.length ? longer[at + shorter.length] : "";
  return !/[0-9.,/]/.test(before) && !/[0-9.,/]/.test(after);
}

/**
 * يرجّع الخيار الصح: من النص لو خيار واحد بس بيطابق، وإلا من الرقم المخزّن.
 * `options` و`answerText` زي ما هما في الصف، و`stored` هو correct_index.
 */
export function resolveCorrectIndex(input: {
  options: unknown;
  answerText: unknown;
  stored: number | null | undefined;
}): ResolvedIndex {
  const stored = typeof input.stored === "number" ? input.stored : null;
  const options = Array.isArray(input.options) ? input.options : [];
  const answer = normaliseAnswerText(input.answerText);

  if (!answer || options.length === 0) {
    return { index: stored, source: "stored", matches: [] };
  }

  const matches: number[] = [];
  options.forEach((option, index) => {
    const text = normaliseAnswerText(option);
    if (!text) return;
    if (text === answer || containsAligned(text, answer) || containsAligned(answer, text)) {
      matches.push(index);
    }
  });

  if (matches.length === 1) return { index: matches[0], source: "text", matches };
  if (matches.length === 0) return { index: stored, source: "fallback_none", matches };
  return { index: stored, source: "fallback_multi", matches };
}

/**
 * نفس الحل مع تسجيل: كل رجوع بيتكتب في admin_audit_log بالصف والقيمتين
 * والفرع اللي اشتغل. التسجيل هو اللي بيحوّل التصحيح من إعادة كتابة لقياس.
 */
export async function resolveAndLog(
  admin: { from: (table: string) => { insert: (row: Record<string, unknown>) => Promise<unknown> } },
  rowId: string | null,
  resolved: ResolvedIndex,
  stored: number | null,
  answerText: unknown
): Promise<ResolvedIndex> {
  if (resolved.source !== "fallback_none" && resolved.source !== "fallback_multi") return resolved;
  try {
    await admin.from("admin_audit_log").insert({
      action: "answer_index_fallback",
      entity_type: "question_bank",
      entity_id: rowId,
      outcome: resolved.source,
      details: {
        stored,
        resolved: resolved.index,
        matches: resolved.matches,
        answer_text: typeof answerText === "string" ? answerText.slice(0, 300) : null,
      },
    });
  } catch {
    // التسجيل مش لازم يوقف التصحيح.
  }
  return resolved;
}
