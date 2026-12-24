/**
 * لوحة ألوان واحدة للمنتج.
 *
 * الأقسام الستة للطالب تُقرأ كعائلة واحدة: نفس التشبّع ونفس الإضاءة، والفرق في الدرجة بس.
 * كل قسم عنده أربع درجات: strong (الأيقونة والخط)، deep (النص الغامق)، mid (الحدود)، tint (الخلفية).
 * أي لون جديد في المنتج يتعرّف هنا، مش في المكوّن.
 */
export const SECTION_PALETTE = {
  amber: { strong: "#B8701E", deep: "#8C5617", mid: "#F5CFA3", tint: "#FEF5EC" },
  rose: { strong: "#B81E2B", deep: "#8C1721", mid: "#F5A3AA", tint: "#FEECED" },
  cyan: { strong: "#1E85B8", deep: "#17658C", mid: "#A3DAF5", tint: "#ECF8FE" },
  emerald: { strong: "#1EB885", deep: "#178C65", mid: "#A3F5DA", tint: "#ECFEF8" },
  violet: { strong: "#921EB8", deep: "#6F178C", mid: "#E0A3F5", tint: "#F9ECFE" },
  indigo: { strong: "#1E45B8", deep: "#17348C", mid: "#A3B8F5", tint: "#ECF0FE" },
} as const;

/**
 * ألوان ورقة الطباعة.
 * الورقة بتتكتب في نافذة جديدة (document.write)، فمفيش CSS vars بتتورّث لها؛
 * القيم دي هي المصدر الوحيد، وبتتحقن في CSS الورقة وقت الطباعة.
 */
export const PRINT_TOKENS = {
  ink: "#0c1a36",
  body: "#334155",
  muted: "#64748b",
  faint: "#94a3b8",
  brand: "#2563eb",
  brandDeep: "#1d4ed8",
  danger: "#b91c1c",
  line: "#cbd5e1",
} as const;
