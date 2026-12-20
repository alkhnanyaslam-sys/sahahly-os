/**
 * وسم مصدر السؤال — إيه اللي الصف مسموح له يقوله عن نفسه.
 *
 * القاعدة (المالك، 20 ديسمبر، 11:09 ص): «الصف ميقدرش يشيل ادّعاء مصدر مش
 * قادر يدعمه». مش «الصف الغير مصنّف ميتطبعش»: السؤال الصح من مصدر خاص
 * مطبوع باسم صاحبه أمين ومفيد، واللي مش أمين إنه يتطبع على إنه وزارة.
 *
 * المشكلة اللي الملف ده بيقفلها: الوسم الحالي في answer-provenance.ts بيقرأ
 * نص `source` الحر. صف مكتوب فيه `ministry_2023` بيطلع له شارة «إجابة رسمية
 * من الوزارة» بمجرد إن الكلمة فيها ministry، ومفيش أي حاجة بتربط الادّعاء
 * ده بملف. الادّعاء لازم يبقى مربوط بدليل على مستوى الملف، مش بكلمة في خانة.
 *
 * الدليل المقبول للوزارة واحد من اتنين:
 *   - source_url على moe.gov.eg، أو
 *   - توثيق مسجّل إن الملف نفسه هو ورقة الوزارة (بصمة/فحص)، لأن نُسخ الوزارة
 *     بتتنسخ على استضافة تانية زي ما هي (امتحان الجيولوجيا ٢٠٢٣ مثلًا).
 * لو مفيش ولا واحد، الصف ميقدرش يقول وزارة حتى لو الخانة بتقول كده.
 */

export type SourceClaim = "ministry" | "publisher" | "unattributed";

export interface SourceClaimInput {
  /** خانة `source` كما هي مخزّنة. */
  source?: string | null;
  /** خانة `source_url`. رابط أو اسم ملف مجرد. */
  sourceUrl?: string | null;
  /** توثيق إن الملف نفسه ورقة وزارة (بيتسجّل مع الملف، مش مع الصف). */
  documentVerified?: boolean | null;
}

export interface SourceClaimResult {
  claim: SourceClaim;
  /** الشارة اللي تتطبع جنب السؤال/الإجابة. */
  badge: string;
  /** سطر تحت الشارة يقول الدليل. */
  note: string;
  /** الادّعاء اللي الصف بيحاول يقوله ومش قادر يدعمه — بيتسجّل، ميتطبعش. */
  unsupportedClaim?: "ministry";
}

const MINISTRY_TEXT = /وزار|ministry|moe\.gov/i;
const MINISTRY_HOST = /(^|\.)moe\.gov\.eg$/i;

/** الرابط بيشاور على ملف وزارة؟ الأسماء المجردة مش روابط. */
export function isMinistryUrl(sourceUrl?: string | null): boolean {
  const url = (sourceUrl ?? "").trim();
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    return MINISTRY_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** الصف عنده دليل إن الملف ورقة وزارة؟ */
export function hasMinistryEvidence(input: SourceClaimInput): boolean {
  return isMinistryUrl(input.sourceUrl) || input.documentVerified === true;
}

export function sourceClaim(input: SourceClaimInput): SourceClaimResult {
  const source = (input.source ?? "").trim();
  const claimsMinistry = MINISTRY_TEXT.test(source);
  const evidence = hasMinistryEvidence(input);

  if (!source) {
    return {
      claim: "unattributed",
      badge: "مصدر غير مسجّل",
      note: "الصف مش مسجّل مصدره، فالورقة مبتقولش إنه من الوزارة.",
    };
  }

  if (claimsMinistry && evidence) {
    return {
      claim: "ministry",
      badge: "من ورقة الوزارة",
      note: `المصدر «${source}» والملف متوثّق كورقة وزارة.`,
    };
  }

  if (claimsMinistry && !evidence) {
    // الادّعاء موجود والدليل غايب: بننزّل الادّعاء لمصدر باسمه، وبنسجّل
    // الادّعاء اللي اتلغي عشان يظهر في التقرير بدل ما يختفي.
    return {
      claim: "publisher",
      badge: "مصدر خارجي",
      note: `المصدر مكتوب «${source}»، بس مفيش ملف وزارة مربوط بالصف، فالورقة مبتقولش وزارة.`,
      unsupportedClaim: "ministry",
    };
  }

  return {
    claim: "publisher",
    badge: "مصدر خارجي",
    note: `المصدر «${source}»، مش مصدر وزارة.`,
  };
}
