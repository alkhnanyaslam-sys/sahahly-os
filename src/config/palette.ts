/**
 * مصدر ألوان هوية نظملي الوحيد (الديمو المعتمد — Fusion identity).
 *
 * أي لون هوية في المنتج ييجي من هنا أو من توكنات CSS المطابقة له
 * في globals.css (--nz-*) وstudent-exact.css (--d-*)، مش hex جديد
 * جوّه مكوّن. الشعار والأيقونات والطباعة بيقرأوا نفس القيم.
 */
export const BRAND_TOKENS = {
  blue: "#1457e6",
  blueDeep: "#0d43b8",
  blueSoft: "#e8f0fe",
  logoFrom: "#2f7bff",
  teal: "#0bb39a",
  tealDeep: "#07856f",
  tealSoft: "#e3f6f1",
  violet: "#7b5cff",
  violetDeep: "#5f3fe0",
  violetSoft: "#efedfd",
  amber: "#f2a93b",
  amberSoft: "#fdf3e0",
  rose: "#ef5d7a",
  roseSoft: "#fdeef1",
  green: "#22a35c",
  greenSoft: "#e6f5ec",
  navy: "#071a42",
  ink: "#0a1e46",
  muted: "#5d6d8c",
  bg: "#f6f7fb",
  line: "#e2e8f4",
} as const;

/**
 * ألوان ورقة الطباعة.
 * الورقة بتتكتب في نافذة جديدة (document.write)، فمفيش CSS vars بتتورّث لها؛
 * القيم دي هي المصدر الوحيد، وبتتحقن في CSS الورقة وقت الطباعة.
 */
export const PRINT_TOKENS = {
  ink: BRAND_TOKENS.ink,
  body: "#334155",
  muted: "#64748b",
  faint: "#94a3b8",
  brand: BRAND_TOKENS.blue,
  brandDeep: BRAND_TOKENS.blueDeep,
  danger: "#b91c1c",
  line: "#cbd5e1",
} as const;
