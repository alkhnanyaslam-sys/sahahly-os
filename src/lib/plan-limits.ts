/**
 * حدود الباقات: مصدر واحد للأرقام.
 *
 * الصفحة الرئيسية بتكتب الحدود من هنا (plans.ts)، والسيرفر بيفرض نفس الأرقام
 * من هنا. يعني الرقم اللي المدرس بيقراه على صفحة الأسعار هو نفسه اللي بيتفرض
 * عليه في التطبيق، ومستحيل يختلفوا.
 *
 * لو الرقم اتغيّر، بيتغيّر في الصفحة وفي الفرض في نفس اللحظة.
 */

export type TeacherPlanId = "starter" | "pro" | "center";

export interface PlanLimits {
  /** أقصى عدد طلاب نشطين. null = مفتوح. */
  maxActiveStudents: number | null;
  /** أقصى عدد أوراق متصححة في الشهر. null = مفتوح (حسب الاتفاق). */
  maxPapersPerMonth: number | null;
  /** أقصى عدد مساعدين. null = مفتوح. */
  maxAssistants: number | null;
  /** أقصى عدد صفحات لملف PDF واحد من طلاب المدرس. */
  pdfPagesPerFile: number;
}

export const PLAN_LIMITS: Record<TeacherPlanId, PlanLimits> = {
  starter: { maxActiveStudents: 150, maxPapersPerMonth: 300, maxAssistants: 1, pdfPagesPerFile: 20 },
  pro: { maxActiveStudents: 600, maxPapersPerMonth: 1500, maxAssistants: null, pdfPagesPerFile: 20 },
  center: { maxActiveStudents: null, maxPapersPerMonth: null, maxAssistants: null, pdfPagesPerFile: 40 },
};

export function normalizePlan(raw: string | null | undefined): TeacherPlanId {
  if (raw === "pro" || raw === "center") return raw;
  return "starter";
}

export function limitsFor(plan: string | null | undefined): PlanLimits {
  return PLAN_LIMITS[normalizePlan(plan)];
}

/**
 * حد التصحيح الآلي في اليوم = عدد الطلاب في الباقة، وبلا حد للسنتر.
 *
 * يوم امتحان عادي معناه ورقة لكل طالب. أي رقم أقل من عدد الطلاب بيحوّل يوم
 * الامتحان نفسه لمراجعة يدوية، وده أسوأ وقت يفشل فيه المنتج. فالحد اليومي هنا
 * بيمنع دفعة غير طبيعية أو حلقة إعادة محاولة بس، والسعة الشهرية هي اللي بتحدد
 * كم يوم امتحان في الشهر.
 */
export function dailyGradingLimit(plan: string | null | undefined): number | null {
  return limitsFor(plan).maxActiveStudents;
}

/** نص عربي للحد، بيستخدم في رسالة الرفض وفي صفحة الأسعار. */
export function limitLabel(value: number | null, unit: string): string {
  return value === null ? `عدد ${unit} غير محدود` : `حتى ${value.toLocaleString("en-US")} ${unit}`;
}


/* ============================ باقات الطالب ============================ */

export type StudentPlanId = "free" | "smart" | "camp";

export interface StudentLimits {
  /** أقصى عدد صفحات لملف PDF واحد. */
  pdfPagesPerFile: number;
  /** أقصى عدد ملفات PDF في الشهر. */
  filesPerMonth: number;
  /**
   * الحد مدى الحياة مش شهري. الباقة المجانية بتقول على الكارت
   * «تلخيص ملفين PDF فقط (مرة واحدة عند التسجيل)»، فالعدّ بيتحسب على كل
   * الملفات اللي رفعها الطالب من أول يوم، مش على الشهر.
   */
  filesLifetime?: boolean;
  /**
   * أقصى عدد كويزات مولّدة من مذكرات الطالب في الشهر.
   * كويزات بنك الأسئلة الجاهزة مش من هنا — حدها اليومي bankQuizzesPerDay.
   */
  quizzesPerMonth: number;
  /** أقصى عدد كويزات بنك أسئلة جاهزة في اليوم. null = بلا حد (وعد اللاندنج). */
  bankQuizzesPerDay: number | null;
  /** أقصى عدد أسئلة في الكويز الواحد. */
  questionsPerQuiz: number;
  /** أقصى عدد جولات أسئلة الامتحان في اليوم. null = بلا حد. */
  examRoundsPerDay: number | null;
  /** أقصى عدد خطط مذاكرة في الشهر. null = بلا حد. */
  studyPlansPerMonth: number | null;
  /**
   * عدد أحدث الأخطاء اللي جدول المراجعة نشط لها. null = كل الأخطاء.
   * المجانية «آخر 10 أخطاء فقط» زي ما مكتوب على بطاقة الأسعار، والفرض
   * في مسار المراجعة نفسه مش في العرض بس.
   */
  mistakesVisible: number | null;
}

/**
 * أرقام باقات الطالب، مطابقة حرفيًا للي مكتوب على صفحة الأسعار.
 * الصفحة بتقرا من هنا والسيرفر بيفرض من هنا، فمستحيل يختلفوا.
 *
 * قرار توحيد (فحص إطلاق ٢٢ ديسمبر ٢٠٢٦): وعد اللاندنج هو نية المنتج —
 * كويزات البنك الجاهزة مجاني ٢ يوميًا ومدفوع بلا حدود، وحد ٣/١٥/٤٠
 * الشهري لكويزات المذكرات المولّدة بس. الفرض اتعدل يطابق الوعد،
 * مش العكس.
 */
export const STUDENT_LIMITS: Record<StudentPlanId, StudentLimits> = {
  free: { pdfPagesPerFile: 2, filesPerMonth: 2, filesLifetime: true, quizzesPerMonth: 3, bankQuizzesPerDay: 2, questionsPerQuiz: 10, examRoundsPerDay: 2, studyPlansPerMonth: 1, mistakesVisible: 10 },
  smart: { pdfPagesPerFile: 20, filesPerMonth: 8, quizzesPerMonth: 15, bankQuizzesPerDay: null, questionsPerQuiz: 10, examRoundsPerDay: null, studyPlansPerMonth: 3, mistakesVisible: null },
  camp: { pdfPagesPerFile: 40, filesPerMonth: 20, quizzesPerMonth: 40, bankQuizzesPerDay: null, questionsPerQuiz: 15, examRoundsPerDay: null, studyPlansPerMonth: null, mistakesVisible: null },
};

export const STUDENT_PLAN_LABELS: Record<StudentPlanId, string> = {
  free: "الباقة المجانية",
  smart: "المذاكرة الذكية",
  camp: "معسكر التفوق",
};

export function normalizeStudentPlan(raw: string | null | undefined): StudentPlanId {
  if (raw === "smart" || raw === "camp") return raw;
  return "free";
}

export function studentLimitsFor(plan: string | null | undefined): StudentLimits {
  return STUDENT_LIMITS[normalizeStudentPlan(plan)];
}

/* ================== الباقة الفعلية بعد انتهاء المدفوع ================== */

/** آخر اشتراك فوترة كما يقراه حسم الباقة. */
export interface LatestSubscription {
  plan_code: string;
  status: string;
  ends_at: string | null;
}

/** اشتراك خلص فعليًا: ملغي/منتهٍ/موقوف، أو نشط ونهايته عدّت. */
export function subscriptionEnded(
  sub: LatestSubscription | null | undefined,
  now: Date = new Date()
): boolean {
  if (!sub) return false;
  if (sub.status === "cancelled" || sub.status === "expired" || sub.status === "suspended") {
    return true;
  }
  return (
    sub.status === "active" &&
    Boolean(sub.ends_at) &&
    Date.parse(sub.ends_at as string) <= now.getTime()
  );
}

/**
 * باقة الطالب الفعلية: المدفوعة اللي جت من اشتراك فوترة وخلصت ترجع
 * مجانية بحدودها (والبيانات زي ما هي)، واللي المالك حطها يدويًا من
 * غير اشتراك فوترة ما بتتلمسش.
 */
export function resolveStudentPlan(
  stored: string | null | undefined,
  sub: LatestSubscription | null | undefined,
  now: Date = new Date()
): StudentPlanId {
  const plan = normalizeStudentPlan(stored);
  if (!sub) return plan;
  if (subscriptionEnded(sub, now) && sub.plan_code === plan) return "free";
  return plan;
}

/**
 * باقة المدرس الفعلية بنفس القاعدة: pro/center اللي جت من اشتراك
 * فوترة وخلصت ترجع لحدود البداية (المجانية الدائمة للمدرس)، مش تفضل
 * بحدود المدفوع للأبد لمجرد إن عمود teachers.plan ما اتصفّرش.
 * باقة حطها المالك يدويًا من غير اشتراك فوترة ما بتتلمسش.
 */
export function resolveTeacherPlan(
  stored: string | null | undefined,
  sub: LatestSubscription | null | undefined,
  now: Date = new Date()
): TeacherPlanId {
  const plan = normalizePlan(stored);
  if (!sub) return plan;
  if (subscriptionEnded(sub, now) && sub.plan_code === plan) return "starter";
  return plan;
}
