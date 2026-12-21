/**
 * ثوابت المسابقة: الشُعب والأنظمة والمحافظات وحالات الملف والموافقات.
 *
 * كل النصوص العربية اللي الطالب بيشوفها موجودة هنا مرة واحدة، عشان الشاشة
 * والسيرفر ما يختلفوش في تسمية، ولأن الحالة المخزّنة (uploaded/approved…)
 * مش هي اللي تتكتب على الشاشة.
 */

export const CONTEST_TRACKS = [
  { value: "science", label: "علمي علوم" },
  { value: "math", label: "علمي رياضة" },
  { value: "literature", label: "أدبي" },
] as const;

export type ContestTrack = (typeof CONTEST_TRACKS)[number]["value"];

export const CONTEST_SYSTEMS = [
  { value: "national_ar", label: "عربي" },
  { value: "national_lang", label: "لغات" },
] as const;

export type ContestSystem = (typeof CONTEST_SYSTEMS)[number]["value"];

export const EGYPT_GOVERNORATES = [
  "القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "الشرقية", "المنوفية",
  "القليوبية", "البحيرة", "الغربية", "بورسعيد", "دمياط", "الإسماعيلية",
  "السويس", "كفر الشيخ", "الفيوم", "بني سويف", "المنيا", "أسيوط",
  "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد",
  "مطروح", "شمال سيناء", "جنوب سيناء",
] as const;

/** أقصى حجم للملف الواحد: نفس حد الحاوية، وأقل من حد الطلب في Vercel. */
export const CONTEST_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** الأنواع المسموحة، ونوع كل امتداد كما يُتوقع أن يكون. */
export const CONTEST_ALLOWED_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const CONTEST_ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".webp"];

export const CONTEST_MAX_FILES_PER_BATCH = 10;

/** الحالة الواحدة التي تهم الطالب، مشجّعة من حالتين: المعالجة والمراجعة. */
export type ContestDisplayStatus =
  | "uploaded"
  | "validating"
  | "processing"
  | "pending_review"
  | "approved"
  | "rejected"
  | "duplicate"
  | "failed";

export const CONTEST_STATUS_LABELS: Record<
  ContestDisplayStatus,
  { label: string; tone: "neutral" | "progress" | "success" | "warning" | "danger" }
> = {
  uploaded: { label: "اترفع", tone: "neutral" },
  validating: { label: "بنفحصه", tone: "progress" },
  processing: { label: "بنقراه ونحلله", tone: "progress" },
  pending_review: { label: "مستني مراجعة", tone: "warning" },
  approved: { label: "مقبول", tone: "success" },
  rejected: { label: "مرفوض", tone: "danger" },
  duplicate: { label: "مكرر", tone: "warning" },
  failed: { label: "فشل", tone: "danger" },
};

/** الحالة المعروضة من حالتين مخزّنتين. */
export function displayStatus(
  processingStatus: string | null,
  reviewStatus: string | null
): ContestDisplayStatus {
  if (reviewStatus === "approved") return "approved";
  if (reviewStatus === "rejected") return "rejected";
  if (reviewStatus === "duplicate") return "duplicate";
  if (reviewStatus === "needs_review") return "pending_review";
  if (processingStatus === "failed") return "failed";
  if (processingStatus === "processing") return "processing";
  if (processingStatus === "validating") return "validating";
  if (processingStatus === "processed") return "pending_review";
  return "uploaded";
}

export const CONTEST_CONSENTS = [
  {
    type: "participation",
    label: "المشاركة في المسابقة",
    detail:
      "لازم توافق عليها عشان تشارك. بتسمح لنا نستقبل ملفاتك ونراجعها ونحسب نقاطك ونعرض اسمك المعروض على المتصدرين.",
    required: true,
  },
  {
    type: "library_use",
    label: "استخدام ملفاتك في المكتبة المشتركة",
    detail:
      "اختيارية. لو وافقت، الملف المقبول ممكن يتاح لطلاب تانيين بعد مراجعة حق استخدامه. لو رفضت، ملفك يفضل للمسابقة وحدها.",
    required: false,
  },
  {
    type: "ai_derivation",
    label: "توليد ملخصات وأسئلة من ملفاتك",
    detail:
      "اختيارية. لو وافقت، نقدر نولّد من الملف المقبول ملخصًا وأسئلة للمنصة. الرفض ما بيقللش نقاطك.",
    required: false,
  },
  {
    type: "marketing",
    label: "رسائل تسويقية عن المسابقات الجاية",
    detail:
      "اختيارية ومنفصلة تمامًا عن المشاركة. رفضها ما بيمنعكش من المسابقة، وما بيأثرش على نقاطك.",
    required: false,
  },
] as const;

export type ContestConsentType = (typeof CONTEST_CONSENTS)[number]["type"];

export const CONSENT_VERSION = "2026-12-1";

export function trackLabel(value: string | null): string {
  return CONTEST_TRACKS.find((t) => t.value === value)?.label ?? "—";
}

export function systemLabel(value: string | null): string {
  return CONTEST_SYSTEMS.find((s) => s.value === value)?.label ?? "—";
}
