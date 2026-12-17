/**
 * أنواع الملخص: تعريف واحد يقرأه النموذج والصفحة والنموذج المرئي للطالب.
 *
 * الفرق بين الأنواع ليس عدد الكلمات فقط: كل نوع بيقول إيه اللي بيتشال
 * وإيه اللي بيزيد، عشان «سريع» يفضل صفحة واحدة و«مفصل» يبقى مراجعة كاملة.
 */

export const STUDENT_SUMMARY_KINDS = ["quick", "simple", "detailed"] as const;
export type StudentSummaryKind = (typeof STUDENT_SUMMARY_KINDS)[number];

export interface SummaryKindSpec {
  id: StudentSummaryKind;
  label: string;
  /** سطر واحد على الكارت. */
  hint: string;
  /** إمتى تستخدمه. */
  when: string;
  /** الطول المتوقع في الواقع، بالكلمات. */
  target: string;
}

export const SUMMARY_KINDS: Record<StudentSummaryKind, SummaryKindSpec> = {
  quick: {
    id: "quick",
    label: "سريع",
    hint: "أهم النقاط في صفحة واحدة",
    when: "قبل الحصة أو قبل ما تدخل تراجع",
    target: "من 200 إلى 350 كلمة",
  },
  simple: {
    id: "simple",
    label: "بسيط",
    hint: "بكلام سهل وأمثلة قريبة",
    when: "لما الدرس مش داخل دماغك",
    target: "من 400 إلى 700 كلمة، جمل قصيرة",
  },
  detailed: {
    id: "detailed",
    label: "مفصل",
    hint: "الدرس كله بأقسامه وأمثلته",
    when: "لمراجعة كاملة قبل الامتحان",
    target: "من 900 إلى 1500 كلمة بأقسام",
  },
};

export const TEACHER_SUMMARY_KIND = "advanced" as const;
export type TeacherSummaryKind = typeof TEACHER_SUMMARY_KIND;

export const TEACHER_SUMMARY_SPEC = {
  label: "متقدم",
  hint: "دقيق ومبني على المادة نفسها",
  when: "لتحضير الشرح وللتصحيح",
  target: "من 1200 إلى 2000 كلمة، بأقسام وشروط وأمثلة محلولة",
} as const;

/** نوع الملخص كما يُقرأ على الشاشة. */
export function kindLabel(kind: string): string {
  if (kind === TEACHER_SUMMARY_KIND) return TEACHER_SUMMARY_SPEC.label;
  return SUMMARY_KINDS[kind as StudentSummaryKind]?.label ?? kind;
}
