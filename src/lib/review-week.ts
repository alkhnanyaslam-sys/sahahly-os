import type { SupabaseClient } from "@supabase/supabase-js";
import { studentLimitsFor, normalizeStudentPlan } from "@/lib/plan-limits";

/**
 * جدول المراجعة الأسبوعي.
 *
 * الأقسام بتتاخد من مادة الطالب نفسه: كل ملف بيتقسم لأجزاء، وكل جزء بيتوزع على
 * يوم من الأسبوع. الباقة المجانية بتفتح أول 10 أقسام بس، والمذاكرة الذكية بتفتح
 * كل حاجة، ومعسكر التفوق بيضيف العرض المتقاطع بين المواد وتقرير المستوى.
 */
export interface WeekSection {
  key: string;
  title: string;
  /** اسم المادة/الملف اللي الجزء جاي منه، بيتعرض على كل جزء في العرض المتقاطع. */
  groupLabel: string;
  materialId: string;
  day: number;
  done: boolean;
}

export interface WeekPlan {
  weekStart: string;
  days: { day: number; label: string; sections: WeekSection[] }[];
  totalSections: number;
  visibleSections: number;
  cap: number | null;
  lockedCount: number;
  crossSubject: boolean;
  weeklyReport: boolean;
  planLabel: string;
}

/** خلط الأجزاء بحيث الأيام تاخد من مواد مختلفة بدل ما تتجمع مادة ورا مادة. */
function interleaveByGroup<T extends { groupLabel: string }>(items: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const list = groups.get(item.groupLabel) ?? [];
    list.push(item);
    groups.set(item.groupLabel, list);
  }
  const queues = [...groups.values()];
  const out: T[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        out.push(next);
        added = true;
      }
    }
  }
  return out;
}

const DAY_LABELS = ["السبت", "الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة"];
const MAX_SECTIONS_PER_MATERIAL = 4;

export function weekStartOf(date = new Date()): string {
  // الأسبوع بيبدأ السبت، زي المدرسة في مصر.
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const shift = (d.getUTCDay() + 1) % 7; // السبت = 0
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

export async function buildWeekPlan(
  admin: SupabaseClient,
  userId: string,
  plan: string | null | undefined
): Promise<WeekPlan> {
  const planId = normalizeStudentPlan(plan);
  const limits = studentLimitsFor(planId);
  const labels = { free: "الباقة المجانية", smart: "المذاكرة الذكية", camp: "معسكر التفوق" };

  const { data: materials } = await admin
    .from("student_materials")
    .select("id, file_name, extracted_text, summary")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const sections: { key: string; title: string; materialId: string; groupLabel: string }[] = [];
  for (const material of (materials ?? []) as {
    id: string;
    file_name: string;
    extracted_text: string | null;
    summary: string | null;
  }[]) {
    const text = (material.summary ?? material.extracted_text ?? "").trim();
    if (text.length < 200) continue;
    const chunks = Math.min(MAX_SECTIONS_PER_MATERIAL, Math.max(1, Math.ceil(text.length / 1500)));
    for (let index = 0; index < chunks; index += 1) {
      sections.push({
        key: `${material.id}#${index + 1}`,
        title: `جزء ${index + 1}`,
        groupLabel: material.file_name.replace(/\.[^.]+$/, ""),
        materialId: material.id,
      });
    }
  }

  const weekStart = weekStartOf();
  const { data: marks } = await admin
    .from("review_week_marks")
    .select("section_key")
    .eq("user_id", userId)
    .eq("week_start", weekStart);
  const done = new Set(((marks ?? []) as { section_key: string }[]).map((row) => row.section_key));

  // الحد: 10 أقسام على المجانية، والباقي مفتوح.
  const cap = planId === "free" ? 10 : null;
  const visible = cap === null ? sections : sections.slice(0, cap);

  // العرض المتقاطع (معسكر التفوق): الأجزاء بتتخلط بين المواد بدل ما تتجمع،
  // وكل جزء بياخد اسم مادته. المذاكرة الذكية بتفضل مجمّعة.
  const ordered = planId === "camp" ? interleaveByGroup(visible) : visible;

  const days = DAY_LABELS.map((label, day) => ({
    day,
    label,
    sections: ordered
      .filter((_, index) => index % 7 === day)
      .map((section) => ({ ...section, day, done: done.has(section.key) })),
  }));

  return {
    weekStart,
    days,
    totalSections: sections.length,
    visibleSections: visible.length,
    cap,
    lockedCount: Math.max(0, sections.length - visible.length),
    crossSubject: planId === "camp",
    weeklyReport: planId === "camp",
    planLabel: labels[planId],
  };
}
