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
  /** شات المدرس: يومي وشهري. */
  chatPerDay: number;
  chatPerMonth: number;
  /** ملخصات المدرس بكل مساراتها: يومي وشهري. */
  summariesPerDay: number;
  summariesPerMonth: number;
  /** توليد امتحان بالذكاء الاصطناعي شهريًا. */
  examGenerationsPerMonth: number;
  /** إصلاح سؤال امتحان بالذكاء الاصطناعي شهريًا. */
  questionRepairsPerMonth: number;
}

/**
 * الحدود النهائية المعتمدة من إسلام 2026-12-28. دي المصدر الوحيد:
 * الفرض الخادمي والعرض في الأسعار والاشتراك والشروط بيقرأوا منها.
 */
export const PLAN_LIMITS: Record<TeacherPlanId, PlanLimits> = {
  starter: {
    maxActiveStudents: 150, maxPapersPerMonth: 300, maxAssistants: 1, pdfPagesPerFile: 20,
    chatPerDay: 50, chatPerMonth: 600, summariesPerDay: 3, summariesPerMonth: 30,
    examGenerationsPerMonth: 20, questionRepairsPerMonth: 40,
  },
  pro: {
    maxActiveStudents: 600, maxPapersPerMonth: 1500, maxAssistants: null, pdfPagesPerFile: 20,
    chatPerDay: 100, chatPerMonth: 1200, summariesPerDay: 6, summariesPerMonth: 60,
    examGenerationsPerMonth: 60, questionRepairsPerMonth: 120,
  },
  center: {
    maxActiveStudents: null, maxPapersPerMonth: null, maxAssistants: null, pdfPagesPerFile: 40,
    chatPerDay: 200, chatPerMonth: 3000, summariesPerDay: 15, summariesPerMonth: 200,
    examGenerationsPerMonth: 200, questionRepairsPerMonth: 400,
  },
};

export const TEACHER_PLAN_LABELS: Record<TeacherPlanId, string> = {
  starter: "باقة البداية",
  pro: "باقة الاحتراف",
  center: "باقة السنتر",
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
  /** مساعد المذاكرة: يومي وشهري. */
  assistantPerDay: number;
  assistantPerMonth: number;
  /** الملخصات بمساريها معًا: يومي وشهري. */
  summariesPerDay: number;
  summariesPerMonth: number;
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
  free: {
    pdfPagesPerFile: 10, filesPerMonth: 2, filesLifetime: true, quizzesPerMonth: 3,
    bankQuizzesPerDay: 2, questionsPerQuiz: 10, examRoundsPerDay: 2,
    studyPlansPerMonth: 1, mistakesVisible: 10,
    assistantPerDay: 10, assistantPerMonth: 100, summariesPerDay: 1, summariesPerMonth: 5,
  },
  // الذكية الشهرية والترم نفس الحدود الشهرية؛ الفرق مدة وسعر بس.
  smart: {
    pdfPagesPerFile: 20, filesPerMonth: 8, quizzesPerMonth: 15,
    bankQuizzesPerDay: null, questionsPerQuiz: 10, examRoundsPerDay: null,
    studyPlansPerMonth: 3, mistakesVisible: null,
    assistantPerDay: 40, assistantPerMonth: 400, summariesPerDay: 2, summariesPerMonth: 20,
  },
  camp: {
    pdfPagesPerFile: 40, filesPerMonth: 20, quizzesPerMonth: 40,
    bankQuizzesPerDay: null, questionsPerQuiz: 15, examRoundsPerDay: null,
    studyPlansPerMonth: 6, mistakesVisible: null,
    assistantPerDay: 80, assistantPerMonth: 1000, summariesPerDay: 4, summariesPerMonth: 40,
  },
};

/** سطر حدود طالب جاهز للعرض من نفس أرقام الفرض. */
export function studentLimitsSentence(plan: StudentPlanId): string {
  const l = STUDENT_LIMITS[plan];
  const files = l.filesLifetime
    ? `${l.filesPerMonth} ملف PDF مرة واحدة عند التسجيل`
    : `${l.filesPerMonth} ملفات PDF شهريًا`;
  const bank = l.bankQuizzesPerDay === null
    ? "كويزات بنك بلا حد"
    : `${l.bankQuizzesPerDay} كويز بنك يوميًا`;
  return `مساعد مذاكرة ${l.assistantPerDay} رسالة يوميًا و${l.assistantPerMonth} شهريًا، ملخصات ${l.summariesPerDay} يوميًا و${l.summariesPerMonth} شهريًا، ${l.quizzesPerMonth} كويز مذكرات شهريًا، ${files}، ${l.studyPlansPerMonth} خطط مذاكرة شهريًا، و${bank}.`;
}

/** سطر حدود مدرس جاهز للعرض من نفس أرقام الفرض. */
export function teacherLimitsSentence(plan: TeacherPlanId): string {
  const l = PLAN_LIMITS[plan];
  const papers = l.maxPapersPerMonth === null
    ? "أوراق تصحيح حسب الاتفاق"
    : `${l.maxPapersPerMonth.toLocaleString("en-US")} ورقة تصحيح شهريًا`;
  return `${papers}، شات ${l.chatPerDay} رسالة يوميًا و${l.chatPerMonth.toLocaleString("en-US")} شهريًا، ملخصات ${l.summariesPerDay} يوميًا و${l.summariesPerMonth} شهريًا، توليد امتحان ${l.examGenerationsPerMonth} شهريًا، وإصلاح أسئلة ${l.questionRepairsPerMonth} شهريًا.`;
}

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
