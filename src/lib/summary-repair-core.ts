/**
 * اكتمال الملخص وإصلاحه — منطق نقي بلا نموذج ولا قاعدة بيانات.
 *
 * العطل الحي: ملخص «موضوع فقط» كان بيقع متقطع 502 بـ
 * SummaryRejectedError «الملخص رجع من غير مصطلحات كفاية» — النموذج
 * أحيانًا يرجّع definitions أقل من الحد (أو مكررة فتتشال في
 * التنضيف)، والفحص كان بعد التوليد فمفيش فرصة إصلاح، والطالب
 * بيخسر حصته على رفض من عندنا. الحكم هنا: إيه الناقص بالظبط،
 * وبرومبت إصلاحي واحد بيطلب الحد الأدنى صراحة، وبعده رسالة
 * واضحة وردّ حصة لو فشل تاني.
 */

export type SummaryKindId = "quick" | "simple" | "detailed" | "advanced";

export interface SummaryCompletenessCounts {
  keyPoints: number;
  sections: number;
  definitions: number;
  teachingPlan: number;
  markingNotes: number;
}

/** الحد الأدنى لكل حقل حسب النوع، ومصدر وفّره المستخدم بيخفف. */
export function summaryMinimums(
  kind: SummaryKindId,
  hasUserSource: boolean
): SummaryCompletenessCounts {
  if (kind === "quick") {
    return { keyPoints: 3, sections: 0, definitions: 0, teachingPlan: 0, markingNotes: 0 };
  }
  if (kind === "simple") {
    return {
      keyPoints: 4,
      sections: 0,
      definitions: hasUserSource ? 0 : 2,
      teachingPlan: 0,
      markingNotes: 0,
    };
  }
  return {
    keyPoints: 4,
    sections: hasUserSource ? 1 : 3,
    definitions: hasUserSource ? 0 : 3,
    teachingPlan: kind === "advanced" ? 3 : 0,
    markingNotes: kind === "advanced" ? 2 : 0,
  };
}

const FIELD_LABELS: Record<keyof SummaryCompletenessCounts, string> = {
  keyPoints: "key_points (نقاط أساسية)",
  sections: "sections (أقسام)",
  definitions: "definitions (مصطلحات معرّفة)",
  teachingPlan: "teaching_plan (خطوات خطة الشرح)",
  markingNotes: "marking_notes (ملاحظات التصحيح)",
};

/** النواقص بصيغة تتقال للنموذج في الإصلاح وللسجل، فاضية = مكتمل. */
export function summaryCompletenessIssues(
  counts: SummaryCompletenessCounts,
  kind: SummaryKindId,
  hasUserSource: boolean
): string[] {
  const minimums = summaryMinimums(kind, hasUserSource);
  const issues: string[] = [];
  (Object.keys(minimums) as (keyof SummaryCompletenessCounts)[]).forEach((field) => {
    if (counts[field] < minimums[field]) {
      issues.push(
        `${FIELD_LABELS[field]}: رجع ${counts[field]} والمطلوب على الأقل ${minimums[field]}`
      );
    }
  });
  return issues;
}

/**
 * هل المحاولة دي تستحق إعادة إصلاحية واحدة؟ موضوع فقط (none) أو
 * مؤرّض بمادة بنك (bank) بس: مفيش مصدر مستخدم يقيّد المحتوى،
 * فالنقص عيب توليد يتصلح بطلب صريح. ملف/نص المستخدم ما بيتعادش
 * — نقصه ممكن يكون من المصدر نفسه، وإعادة الطلب ما بتزودش مصدر.
 */
export function shouldRepairSummary(input: {
  sourceKind: "file" | "text" | "bank" | "none";
  attempt: number;
}): boolean {
  return input.attempt === 0 && (input.sourceKind === "none" || input.sourceKind === "bank");
}

/** برومبت الإصلاح: نفس الملخص، بالنواقص والحدود صريحة وبلا تكرار. */
export function summaryRepairInstruction(
  issues: string[],
  kind: SummaryKindId,
  hasUserSource: boolean
): string {
  const minimums = summaryMinimums(kind, hasUserSource);
  const required = (Object.keys(minimums) as (keyof SummaryCompletenessCounts)[])
    .filter((field) => minimums[field] > 0)
    .map((field) => `${FIELD_LABELS[field]} على الأقل ${minimums[field]}`)
    .join("، ");
  return [
    "محاولة إصلاح واحدة: الرد السابق اترفض لأنه ناقص —",
    ...issues.map((issue) => `- ${issue}.`),
    `اكتب الملخص كاملًا من جديد بنفس الموضوع والقواعد، واتأكد قبل ما ترد إن: ${required}.`,
    "المصطلحات لازم تكون مختلفة فعلًا (مصطلح ومعناه)، مش نفس المصطلح بصياغات مختلفة، وكل قسم/نقطة تضيف معلومة جديدة من غير حشو ولا تكرار.",
    "أعد JSON فقط وفق المخطط المحدد، وكل الحقول موجودة.",
  ].join("\n");
}

/** رسالة الفشل بعد الإصلاح: صريحة، وبتقول إن الحصة رجعت. */
export const SUMMARY_REJECTED_MESSAGE =
  "الملخص رجع ناقص مرتين فما حفظناهوش، وما اتخصمش من رصيدك. جرّب تاني، أو حدّد الموضوع أكتر (اسم الدرس أو الباب) عشان يطلع مكتمل.";
