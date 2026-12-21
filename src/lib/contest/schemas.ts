import { z } from "zod";
import { CONTEST_CONSENTS } from "./config";

/**
 * مخططات المسابقة. كل ما يدخل السيرفر من المتصفح يعدّي من هنا أولًا.
 * القاعدة: الشاشة تتحقق للسرعة، والسيرفر يتحقق للحقيقة، والقاعدة تتحقق للسلامة.
 */

const uuid = z.string().uuid("البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني.");

export const consentTypes = CONTEST_CONSENTS.map((c) => c.type) as [
  string,
  ...string[],
];

export const consentInputSchema = z.object({
  type: z.enum(consentTypes as [string, ...string[]]),
  granted: z.boolean(),
});

export const participantProfileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(3, "اكتب اسمك الثلاثي.")
    .max(100, "الاسم طويل جدًا."),
  display_name: z
    .string()
    .trim()
    .min(2, "الاسم المعروض قصير جدًا.")
    .max(40, "الاسم المعروض 40 حرفًا على الأكثر.")
    .optional(),
  whatsapp: z
    .string()
    .trim()
    .min(8, "رقم الواتساب مش مظبوط.")
    .max(20, "رقم الواتساب مش مظبوط."),
  academic_track: z.enum(["science", "math", "literature"], {
    errorMap: () => ({ message: "اختار الشعبة." }),
  }),
  educational_system: z.enum(["national_ar", "national_lang"], {
    errorMap: () => ({ message: "اختار النظام التعليمي." }),
  }),
  governorate: z.string().trim().min(2, "اختار المحافظة.").max(60),
  center_id: uuid.nullable().optional(),
  grade_id: uuid.nullable().optional(),
  consents: z
    .array(consentInputSchema)
    .min(1, "الموافقة على المشاركة مطلوبة.")
    .max(8),
});

export type ParticipantProfileInput = z.infer<typeof participantProfileSchema>;

export const consentUpdateSchema = z.object({
  consents: z.array(consentInputSchema).min(1).max(8),
});

/**
 * طلب كود التحقق: الرقم/البريد نفسه ما بيتبعتش من المتصفح، بنستخدم اللي
 * مسجّل في صف المشاركة. القناة الافتراضية بريد، لأنها الشغالة دلوقتي.
 */
export const otpRequestSchema = z.object({
  channel: z.enum(["email", "whatsapp"]).default("email"),
});

/** قرار فريق المسابقة على مشارك: موافقة أو رفض، بسبب اختياري. */
export const participantDecisionSchema = z.object({
  participant_id: uuid,
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(500, "الملاحظة 500 حرف على الأكثر.").optional(),
});

export const otpVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "الكود 6 أرقام."),
});

/** نيّة رفع: السيرفر بيرد برابط رفع موقّع، والملف ما بيعدّيش من الدالة. */
export const uploadIntentSchema = z.object({
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.string().trim().min(3).max(120),
  file_size: z
    .number()
    .int()
    .positive("حجم الملف مش مظبوط.")
    .max(25 * 1024 * 1024, "الملف أكبر من 25 ميجابايت."),
});

export const uploadCompleteSchema = z.object({
  upload_id: uuid,
  sha256_hash: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, "بصمة الملف مش مظبوطة.")
    .optional(),
});

export const reviewDecisionSchema = z.object({
  upload_id: uuid,
  decision: z.enum(["approve", "reject", "needs_more_review", "reclassify"]),
  notes: z.string().trim().max(2000).optional(),
  rejection_reason: z.string().trim().max(500).optional(),
  subject: z.string().trim().max(80).optional(),
  chapter: z.string().trim().max(120).optional(),
  lesson: z.string().trim().max(160).optional(),
});

export const pointsAdjustmentSchema = z.object({
  participant_id: uuid,
  points: z.number().int().min(-1000).max(1000),
  reason: z.string().trim().min(5, "اكتب سبب التعديل.").max(500),
});

export const contestSettingsSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(4000).optional(),
  status: z
    .enum(["draft", "scheduled", "active", "judging", "closed", "archived"])
    .optional(),
  starts_at: z.string().datetime().nullable().optional(),
  ends_at: z.string().datetime().nullable().optional(),
  points_per_file_max: z.number().int().min(0).max(1000).optional(),
  points_per_day_max: z.number().int().min(0).max(100000).optional(),
  uploads_per_day_max: z.number().int().min(0).max(1000).optional(),
});
