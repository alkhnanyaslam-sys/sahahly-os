import type { DemoIconName } from "@/components/DemoIcon";

/**
 * جدول أيقونة/لون كل مادة — مصدر واحد (SUBJECT_DEFS الديمو حرفيًا).
 * كان مكررًا في أجسام الطالب وهيكل المصادقة والشرح التعريفي؛
 * دلوقتي التلاتة بيقرأوا من هنا فمفيش نسخ بتختلف.
 */
export interface SubjectStyle {
  icon: DemoIconName | "arabic" | "english";
  color: string;
  soft: string;
}

export const SUBJECT_STYLE: Record<string, SubjectStyle> = {
  "الفيزياء": { icon: "atom", color: "#2563eb", soft: "#eaf1fe" },
  "الكيمياء": { icon: "flask", color: "#0aa88f", soft: "#e3f6f1" },
  "الأحياء": { icon: "dna", color: "#22a35c", soft: "#e6f5ec" },
  "الرياضيات": { icon: "sigma", color: "#7c6ce8", soft: "#efedfd" },
  "اللغة العربية": { icon: "arabic", color: "#f2a93b", soft: "#fdf3e0" },
  "اللغة الإنجليزية": { icon: "english", color: "#ef5d7a", soft: "#fdeef1" },
  "التاريخ": { icon: "landmark", color: "#b07a45", soft: "#f7efe4" },
  "الجغرافيا": { icon: "globe", color: "#0891b2", soft: "#e0f4f9" },
  "الفلسفة والمنطق": { icon: "brain", color: "#8b5cf6", soft: "#f1eafd" },
  "علوم متكاملة": { icon: "flask", color: "#0aa88f", soft: "#e3f6f1" },
};

export function subjectStyle(name: string): SubjectStyle {
  const exact = SUBJECT_STYLE[name];
  if (exact) return exact;
  const key = Object.keys(SUBJECT_STYLE).find(
    (k) => name.includes(k.replace(/^ال/, "")) || k.includes(name)
  );
  return key ? SUBJECT_STYLE[key]! : { icon: "book", color: "#2563eb", soft: "#eaf1fe" };
}
