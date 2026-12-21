import type { LedgerEventType, PointRuleRow } from "./types";

/**
 * حساب النقاط: دالة نقية، مفيش قاعدة بيانات ولا شبكة.
 *
 * القاعدة اللي طالبها الموجز: النقاط مش على عدد الملفات. الملف الواحد بياخد
 * نقاط المحتوى الجديد كاملة، والباقي مشروط بجودة مقيسة: درجة الجودة والوضوح
 * والاكتمال والتصنيف. اللي مش مقيس ما بياخدش نقاط، وده مقصود.
 */

export interface QualityBreakdown {
  /** 0..100 من تقييم الجودة. */
  quality: number;
  clarity: number;
  completeness: number;
  /** 0..1 ثقة التصنيف. */
  confidence: number;
  subject: string | null;
}

export interface AwardLine {
  event_type: LedgerEventType;
  points: number;
  reason: string;
}

export const DEFAULT_POINT_RULES: Record<string, number> = {
  unique_content: 20,
  quality: 10,
  clarity: 5,
  completeness: 5,
  classification: 5,
};

export function rulesToMap(rules: PointRuleRow[] | null | undefined): Record<string, number> {
  const map = { ...DEFAULT_POINT_RULES };
  for (const rule of rules ?? []) {
    if (rule.is_active) map[rule.rule_key] = rule.points;
  }
  return map;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** نصيب مشروط بدرجة: كامل فوق 75، نص فوق 50، ولا حاجة تحت كده. */
function tiered(full: number, score: number): number {
  const value = clampScore(score);
  if (value >= 75) return full;
  if (value >= 50) return Math.floor(full / 2);
  return 0;
}

export function planAwards(
  breakdown: QualityBreakdown,
  rules: Record<string, number> = DEFAULT_POINT_RULES
): AwardLine[] {
  const lines: AwardLine[] = [];

  // المحتوى الجديد: الملف اتقبل، وده مشروط بالمراجعة قبل الوصول هنا.
  const unique = rules.unique_content ?? 0;
  if (unique > 0) {
    lines.push({ event_type: "unique_content", points: unique, reason: "محتوى جديد مقبول" });
  }

  const quality = tiered(rules.quality ?? 0, breakdown.quality);
  if (quality > 0) {
    lines.push({
      event_type: "quality",
      points: quality,
      reason: `جودة ${clampScore(breakdown.quality)} من 100`,
    });
  }

  const clarity = tiered(rules.clarity ?? 0, breakdown.clarity);
  if (clarity > 0) {
    lines.push({
      event_type: "clarity",
      points: clarity,
      reason: `وضوح ${clampScore(breakdown.clarity)} من 100`,
    });
  }

  const completeness = tiered(rules.completeness ?? 0, breakdown.completeness);
  if (completeness > 0) {
    lines.push({
      event_type: "completeness",
      points: completeness,
      reason: `اكتمال ${clampScore(breakdown.completeness)} من 100`,
    });
  }

  // التصنيف: بلا مادة محددة مفيش نقاط، لأن النقاط على تصنيف مش على تخمين.
  const classificationFull = rules.classification ?? 0;
  const confidence = Number.isFinite(breakdown.confidence) ? breakdown.confidence : 0;
  if (classificationFull > 0 && breakdown.subject) {
    if (confidence >= 0.8) {
      lines.push({
        event_type: "classification",
        points: classificationFull,
        reason: `تصنيف ${breakdown.subject} بثقة ${Math.round(confidence * 100)}%`,
      });
    } else if (confidence >= 0.6) {
      lines.push({
        event_type: "classification",
        points: Math.floor(classificationFull / 2),
        reason: `تصنيف ${breakdown.subject} بثقة متوسطة ${Math.round(confidence * 100)}%`,
      });
    }
  }

  return lines;
}

export function totalAward(lines: AwardLine[]): number {
  return lines.reduce((sum, line) => sum + line.points, 0);
}
