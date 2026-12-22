/**
 * أدوار إدارية متدرجة لمركز تحكم المالك — مصفوفة صلاحيات نقية.
 *
 * المالك (owner) هو الحساب الحالي الوحيد ببريد مقيّد + عضوية
 * platform_admins، وصلاحياته كاملة زي ما هي. الأدوار اللي تحته بتتفعّل
 * بس لما المالك يعيّنها صراحة من صفحة «الأدوار الإدارية»؛ محدش بياخد
 * صلاحية جديدة بمجرد نشر الكود أو تطبيق الترحيل.
 *
 * الفرض خادمي في كل صفحة وAPI مالك (requireAdminScope / guardOwnerApi)،
 * وإخفاء عناصر التنقّل في الواجهة مجرد راحة استخدام مش حماية.
 */

export type AdminRole =
  | "owner"
  | "admin"
  | "content_manager"
  | "reviewer"
  | "support"
  | "analyst";

/** الأدوار اللي المالك يقدر يعيّنها — المالك نفسه مش قابل للتعيين. */
export const ASSIGNABLE_ADMIN_ROLES = [
  "admin",
  "content_manager",
  "reviewer",
  "support",
  "analyst",
] as const;

export type AssignableAdminRole = (typeof ASSIGNABLE_ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  owner: "المالك",
  admin: "مدير عام (Admin)",
  content_manager: "مدير محتوى (Content Manager)",
  reviewer: "مراجع (Reviewer)",
  support: "دعم (Support)",
  analyst: "محلّل (Analyst)",
};

export const ADMIN_ROLE_DESCRIPTIONS: Record<AssignableAdminRole, string> = {
  admin:
    "تشغيل المنصة كله: مستخدمون ومحتوى ومدفوعات وإشعارات ونسخ احتياطي. لا يعيّن أدوار ولا يغيّر إعدادات المنصة العامة.",
  content_manager:
    "بنك الأسئلة والكتب والمواد والاستيراد والجودة والاختبارات. لا يرى المدفوعات ولا يدير الحسابات.",
  reviewer:
    "مراجعة الأسئلة: حجز وإلغاء حجز واعتماد ضمن الجودة. لا ينشئ ولا يستورد ولا يحذف محتوى.",
  support:
    "مساعدة المستخدمين: عرض الحسابات والطلاب والمدرسين والمدفوعات والنتائج. لا يعدّل ولا يصدّر بيانات.",
  analyst:
    "قراءة فقط: التحليلات والنظرة العامة والمدفوعات والنتائج والجودة. لا أي إجراء تعديلي.",
};

export type AdminScope =
  | "dashboard.view"
  | "analytics.view"
  | "users.view"
  | "users.manage"
  | "users.export"
  | "content.view"
  | "content.manage"
  | "content.review"
  | "books.view"
  | "books.manage"
  | "subjects.manage"
  | "quizzes.view"
  | "quizzes.manage"
  | "results.view"
  | "payments.view"
  | "payments.manage"
  | "subscriptions.manage"
  | "notifications.manage"
  | "ingestion.manage"
  | "jobs.view"
  | "backup.manage"
  | "audit.view"
  | "security.view"
  | "settings.view"
  | "settings.write"
  | "roles.manage"
  | "search.use";

export const ALL_ADMIN_SCOPES: readonly AdminScope[] = [
  "dashboard.view",
  "analytics.view",
  "users.view",
  "users.manage",
  "users.export",
  "content.view",
  "content.manage",
  "content.review",
  "books.view",
  "books.manage",
  "subjects.manage",
  "quizzes.view",
  "quizzes.manage",
  "results.view",
  "payments.view",
  "payments.manage",
  "subscriptions.manage",
  "notifications.manage",
  "ingestion.manage",
  "jobs.view",
  "backup.manage",
  "audit.view",
  "security.view",
  "settings.view",
  "settings.write",
  "roles.manage",
  "search.use",
];

/**
 * مصفوفة النطاقات لكل دور. أي نطاق مش مكتوب = مرفوض.
 * - settings.write وroles.manage للمالك بس (إعدادات المنصة وتعيين الأدوار).
 * - التصدير (users.export) للمدير العام والمالك بس: بيانات شخصية.
 */
export const ROLE_SCOPES: Record<AdminRole, readonly AdminScope[]> = {
  owner: ALL_ADMIN_SCOPES,
  admin: ALL_ADMIN_SCOPES.filter(
    (scope) => scope !== "roles.manage" && scope !== "settings.write"
  ),
  content_manager: [
    "dashboard.view",
    "content.view",
    "content.manage",
    "content.review",
    "books.view",
    "books.manage",
    "subjects.manage",
    "quizzes.view",
    "quizzes.manage",
    "results.view",
    "ingestion.manage",
    "jobs.view",
    "search.use",
  ],
  reviewer: [
    "dashboard.view",
    "content.view",
    "content.review",
    "books.view",
    "quizzes.view",
    "search.use",
  ],
  support: [
    "dashboard.view",
    "users.view",
    "results.view",
    "payments.view",
    "search.use",
  ],
  analyst: [
    "dashboard.view",
    "analytics.view",
    "users.view",
    "content.view",
    "books.view",
    "quizzes.view",
    "results.view",
    "payments.view",
    "jobs.view",
    "search.use",
  ],
};

export function isAdminRole(value: unknown): value is AdminRole {
  return (
    value === "owner" ||
    (typeof value === "string" &&
      (ASSIGNABLE_ADMIN_ROLES as readonly string[]).includes(value))
  );
}

export function isAssignableAdminRole(
  value: unknown
): value is AssignableAdminRole {
  return (
    typeof value === "string" &&
    (ASSIGNABLE_ADMIN_ROLES as readonly string[]).includes(value)
  );
}

export function roleHasScope(role: AdminRole, scope: AdminScope): boolean {
  return ROLE_SCOPES[role].includes(scope);
}

export function scopesForRole(role: AdminRole): readonly AdminScope[] {
  return ROLE_SCOPES[role];
}
