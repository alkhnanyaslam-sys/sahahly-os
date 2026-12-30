import { z } from "zod";

/* ------------------------------------------------------------------ */
/* أنواع أساسية قابلة لإعادة الاستخدام                                  */
/* ------------------------------------------------------------------ */

export const uuidSchema = z.string().uuid("البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني.");

export const studentCodeSchema = z
  .string()
  .trim()
  // 8 مش 3: الكود هو البوابة الوحيدة لتسليم الطالب، وكود قصير بيتخمّن.
  .min(8, "كود الطالب لازم 8 حروف على الأقل عشان محدش يخمّنه.")
  .max(32, "كود الطالب طويل جدًا.")
  .regex(/^[A-Za-z0-9_-]+$/, "كود الطالب فيه رموز مش مسموحة.");

export const egyptPhoneSchema = z
  .string()
  .trim()
  .regex(
    /^(?:\+?20|0)?1[0125]\d{8}$/,
    "رقم الموبايل مش مظبوط (مثال: 01012345678)."
  );

export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "صيغة الشهر لازم تكون YYYY-MM.");

export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "صيغة التاريخ لازم تكون YYYY-MM-DD.");

/* ------------------------------------------------------------------ */
/* التسليمات                                                            */
/* ------------------------------------------------------------------ */

export const createSubmissionSchema = z.object({
  student_code: studentCodeSchema,
  assessment_id: uuidSchema,
  /** مسارات الملفات داخل حاوية raw-submissions بعد رفعها. */
  file_paths: z
    .array(z.string().min(1).max(512))
    .min(1, "لازم ترفع صورة واحدة على الأقل.")
    .max(20, "الحد الأقصى 20 ملفًا لكل تسليم."),
  /** إجابة السؤال المقالي المكتوبة على الكيبورد. بتتخزن للمدرس، مش للتصحيح الآلي. */
  essay_answer: z.string().trim().max(8000).nullable().optional(),
});

export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;

/* ------------------------------------------------------------------ */
/* الاعتماد والمراجعة                                                    */
/* ------------------------------------------------------------------ */

export const approveQuestionSchema = z.object({
  question_number: z.number().int().min(0),
  awarded_mark: z.number().min(0),
  ai_comment: z.string().max(1000).nullable().optional(),
});

export const approveSubmissionSchema = z.object({
  questions: z.array(approveQuestionSchema).min(1, "مفيش أسئلة تعتمدها."),
  feedback_summary: z.string().max(2000).nullable().optional(),
  send_to_parent: z.boolean().optional(),
});

export type ApproveSubmissionInput = z.infer<typeof approveSubmissionSchema>;

/* ------------------------------------------------------------------ */
/* الحضور                                                               */
/* ------------------------------------------------------------------ */

/** كود حضور متجدد موقّع: NZ1.<uuid>.<window>.<sig> (src/lib/attendance-qr.ts). */
export const attendanceQrTokenSchema = z
  .string()
  .trim()
  .max(128, "كود الحضور طويل جدًا.")
  .regex(
    /^NZ1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.\d{1,12}\.[A-Za-z0-9_-]{16,64}$/i,
    "كود الحضور مش مظبوط. خلي الطالب يعرض الكود تاني وامسحه."
  );

export const attendanceScanSchema = z.object({
  // البطاقة المطبوعة (كود ثابت) أو كود الحضور المتجدد من موبايل الطالب.
  student_code: z.union([studentCodeSchema, attendanceQrTokenSchema]),
  group_id: uuidSchema.nullable().optional(),
  session_date: dateKeySchema.optional(),
  /** تسجيل الحضور كحصة تعويضية يدويًا. */
  is_makeup: z.boolean().optional(),
});

export type AttendanceScanInput = z.infer<typeof attendanceScanSchema>;

/* ------------------------------------------------------------------ */
/* الذكاء الاصطناعي                                                     */
/* ------------------------------------------------------------------ */

export const aiGradeSchema = z.object({
  submission_id: uuidSchema,
});

export const generateExamSchema = z.object({
  source_text: z.string().trim().max(20000).optional(),
  /** مسار ملف الامتحان المرفوع (صورة/PDF) في حاوية mark-schemes. */
  source_file_path: z.string().min(1).max(512).optional(),
  models_count: z.number().int().min(1).max(5).default(3),
});

export type GenerateExamInput = z.infer<typeof generateExamSchema>;

/** إعادة توليد سؤال واحد بعد ما الفحص الحسابي لقى تناقض في حله. */
export const repairExamQuestionSchema = z.object({
  source_text: z.string().trim().max(20000).optional(),
  source_file_path: z.string().min(1).max(512).optional(),
  label: z.string().trim().min(1).max(8),
  problem: z.string().trim().max(500).optional(),
  question: z.object({
    number: z.number().int(),
    text: z.string().max(4000),
    marks: z.number().min(0),
    answer: z.string().max(4000),
    solution_steps: z.string().max(8000),
  }),
});

export type RepairExamQuestionInput = z.infer<typeof repairExamQuestionSchema>;

export const generateSummarySchema = z.object({
  /** اسم الموضوع وحده كافٍ لتوليد فوري؛ المصدر اختياري. */
  topic: z.string().trim().min(2, "اكتب الموضوع.").max(200),
  /** مادة المدرس؛ لو فاضية ناخدها من ملفه، وأي مادة تانية تترفض 403. */
  subject: z.string().trim().max(100).optional(),
  /** نص يلصقه المدرس — اختياري، لا إلزامي. */
  source_text: z.string().trim().max(20000).optional(),
  /** ملف موجود أصلًا على المنصة: نموذج إجابة واجب، أو ملف رفعه لمولّد الامتحانات. اختياري. */
  source_file_path: z.string().min(1).max(512).optional(),
});

export type GenerateSummaryInput = z.infer<typeof generateSummarySchema>;


/* ------------------------------------------------------------------ */
/* الواتساب                                                             */
/* ------------------------------------------------------------------ */

export const whatsappSendSchema = z.object({
  student_id: uuidSchema.nullable().optional(),
  recipient_phone: z.string().min(8).max(20),
  message_type: z.enum(["grade_report", "attendance_alert", "payment_reminder"]),
  message: z.string().trim().min(1).max(4000),
  document_url: z.string().url().optional(),
  document_filename: z.string().max(200).optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export type WhatsAppSendInput = z.infer<typeof whatsappSendSchema>;

/* ------------------------------------------------------------------ */
/* الطلاب والمجموعات والمدفوعات                                          */
/* ------------------------------------------------------------------ */

export const groupSchema = z.object({
  name: z.string().trim().min(2, "اسم المجموعة قصير جدًا.").max(100),
  grade_level: z.string().trim().min(1, "اختار المرحلة الدراسية.").max(100),
  schedule_info: z.string().trim().max(300).nullable().optional(),
  /** ميعاد المجموعة: اختياري، وبيتبعت عليه تنبيه للمدرس قبلها بساعة. */
  weekday: z.coerce.number().int().min(0).max(6).nullable().optional(),
  starts_at: z.string().trim().regex(/^\d{2}:\d{2}$/, "اكتب الوقت زي 17:30.").nullable().optional(),
});

export type GroupInput = z.infer<typeof groupSchema>;

export const studentSchema = z.object({
  name: z.string().trim().min(2, "اسم الطالب قصير جدًا.").max(120),
  student_code: studentCodeSchema.optional(),
  group_id: uuidSchema.nullable().optional(),
  student_phone: egyptPhoneSchema.nullable().optional().or(z.literal("")),
  parent_phone: egyptPhoneSchema,
  is_active: z.boolean().default(true),
});

export type StudentInput = z.infer<typeof studentSchema>;

export const paymentSchema = z.object({
  student_id: uuidSchema,
  month: monthKeySchema,
  amount: z.number().min(0, "المبلغ ماينفعش يكون بالسالب."),
  status: z.enum(["paid", "partial", "unpaid"]),
});

export type PaymentInput = z.infer<typeof paymentSchema>;

/* ------------------------------------------------------------------ */
/* الامتحانات والواجبات                                                  */
/* ------------------------------------------------------------------ */

export const assessmentSchema = z.object({
  title: z.string().trim().min(2, "العنوان قصير جدًا.").max(150),
  type: z.enum(["homework", "quiz", "mock_exam"]),
  group_id: uuidSchema.nullable().optional(),
  total_marks: z.number().positive("الدرجة الكلية لازم تكون أكبر من صفر."),
  mark_scheme_url: z.string().max(512).nullable().optional(),
  deadline: z.string().datetime({ offset: true }).nullable().optional(),
  /**
   * شكل الامتحان: اختيار من متعدد بس، أو اختيار من متعدد + سؤال مقالي.
   * المقالي بيتكتب على الكيبورد وقت التسليم، بيتخزن للمدرس يصححه،
   * وعمره ما بيتصحح آليًا.
   */
  answer_mode: z.enum(["mcq", "mcq_essay"]).optional().default("mcq"),
  duration_minutes: z.number().int().min(1).max(600).nullable().optional(),
  expected_question_count: z.number().int().min(1).max(500).nullable().optional(),
});

export type AssessmentInput = z.infer<typeof assessmentSchema>;

/* ------------------------------------------------------------------ */
/* الدخول والتسجيل                                                      */
/* ------------------------------------------------------------------ */

export const loginSchema = z.object({
  // الإيميل بيتخزن بحروف صغيرة: الدخول بـ Ahmed@… لازم يلاقي نفس الحساب.
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط."),
  password: z.string().min(6, "كلمة السر 6 حروف على الأقل."),
});

export const signupSchema = z.object({
  name: z.string().trim().min(2, "الاسم قصير جدًا.").max(100),
  // خطوة إنشاء حساب المدرس الأولى زي الديمو: اسم وبريد وكلمة سر
  // بس. المادة والهاتف حقول حقيقية لازمة لسجل المدرس وبيتاخدوا
  // في خطوة الجاهزية اللاحقة من غير تغيير schema قاعدة البيانات.
  subject: z.string().trim().min(2, "اكتب المادة.").max(100).optional(),
  phone: egyptPhoneSchema.optional(),
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط."),
  password: z.string().min(8, "كلمة السر 8 حروف على الأقل."),
});

export const emailOnlySchema = z.object({
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط."),
});

export const newPasswordSchema = z
  .object({
    password: z.string().min(8, "كلمة السر 8 حروف على الأقل."),
    confirmPassword: z.string().min(8, "اكتب كلمة السر تاني."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "كلمتا السر مش متطابقتين.",
    path: ["confirmPassword"],
  });

export type EmailOnlyInput = z.infer<typeof emailOnlySchema>;
export type NewPasswordInput = z.infer<typeof newPasswordSchema>;

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;

/* ------------------------------------------------------------------ */
/* أدوات مساعدة                                                         */
/* ------------------------------------------------------------------ */

/**
 * يحوّل أول خطأ في نتيجة zod إلى رسالة عربية مناسبة للعرض.
 */
// رسائل zod الافتراضية إنجليزي (Required / Invalid input / Expected string…)،
// وممنوع أي رسالة إنجليزي توصل للمستخدم. أي رسالة افتراضية بترجع للبديل العربي.
// zod 4 غيّرت صياغة الافتراضيات (Invalid option / Invalid ISO datetime /
// Invalid discriminator value / Invalid string: …) فالقاعدة بقت: أي رسالة
// بتبدأ بـ Invalid أو Too small/big أو Expected هي افتراضية إنجليزي.
const ZOD_DEFAULT_MESSAGE =
  /^(Required|Invalid\b|Expected |String must contain|Number must be|Array must contain|Unrecognized key|Too small|Too big)/i;

export function firstZodError(
  error: z.ZodError,
  fallback = "البيانات اللي دخلتها مش مظبوطة."
): string {
  const message = error.issues[0]?.message ?? "";
  if (!message) return fallback;
  return ZOD_DEFAULT_MESSAGE.test(message) ? fallback : message;
}

/* ------------------------------------------------------------------ */
/* طلب دفع وإثبات تحويل                                                */
/* ------------------------------------------------------------------ */

export const paymentRequestSchema = z.object({
  student_id: uuidSchema,
  month: monthKeySchema,
  amount: z.number().positive("أدخل مبلغًا أكبر من صفر."),
  note: z.string().trim().max(200, "الملاحظة طويلة.").optional(),
});

export type PaymentRequestInput = z.infer<typeof paymentRequestSchema>;

export const paymentDecisionSchema = z
  .object({
    payment_id: uuidSchema,
    action: z.enum(["settle", "cancel"]),
    /** سبب الرفض: مطلوب لما المدرس يرفض، والطالب بيشوفه في صفحته. */
    reason: z.string().trim().max(300).optional(),
  })
  .refine((value) => value.action !== "cancel" || Boolean(value.reason && value.reason.length >= 3), {
    message: "اكتب سبب الرفض عشان الطالب يعرف يعمل إيه.",
    path: ["reason"],
  });

export type PaymentDecisionInput = z.infer<typeof paymentDecisionSchema>;
