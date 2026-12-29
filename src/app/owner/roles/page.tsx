import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import {
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  ALL_ADMIN_SCOPES,
  ASSIGNABLE_ADMIN_ROLES,
  ROLE_SCOPES,
  type AdminScope,
} from "@/lib/admin-roles";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { ownerTimeout } from "@/lib/owner-center";
import { anyTable } from "@/lib/owner-ops";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr } from "@/lib/utils";
import {OWNER_TABS, SectionTabs } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import { AssignRoleForm, StaffRowActions, type StaffRow } from "./roles-client";

export const metadata: Metadata = { title: "الأدوار الإدارية" };
export const dynamic = "force-dynamic";

const SCOPE_LABELS: Record<AdminScope, string> = {
  "dashboard.view": "النظرة العامة",
  "analytics.view": "التحليلات",
  "users.view": "عرض المستخدمين",
  "users.manage": "إدارة الحسابات والتفعيل",
  "users.export": "تصدير البيانات",
  "content.view": "عرض بنك الأسئلة",
  "content.manage": "إنشاء وتعديل واستيراد الأسئلة",
  "content.review": "مراجعة وحجز الأسئلة",
  "books.view": "عرض الكتب والمصادر",
  "books.manage": "إدارة الكتب والمصادر",
  "subjects.manage": "إدارة المواد والصفوف",
  "quizzes.view": "عرض الاختبارات",
  "quizzes.manage": "إدارة الاختبارات",
  "results.view": "النتائج",
  "payments.view": "عرض المدفوعات",
  "payments.manage": "إدارة المدفوعات",
  "subscriptions.manage": "الاشتراكات والباقات",
  "notifications.manage": "الإشعارات والإعلانات",
  "ingestion.manage": "الاستيراد AI",
  "jobs.view": "المهام والعمليات",
  "backup.manage": "النسخ الاحتياطي والتنظيف",
  "audit.view": "سجل النشاط",
  "security.view": "الأمان",
  "settings.view": "عرض إعدادات المنصة",
  "settings.write": "تغيير إعدادات المنصة",
  "roles.manage": "تعيين الأدوار الإدارية",
  "search.use": "البحث الشامل",
};

export default async function OwnerRolesPage() {
  await requireAdminScope("roles.manage");
  const admin = createAdminClient();

  const { data, error } = await anyTable(admin, "platform_admins")
    .select("user_id, role, is_active, created_at")
    .order("created_at", { ascending: true })
    .limit(100)
    .abortSignal(ownerTimeout(8000));

  const migrationMissing = Boolean(
    error &&
      (error.code === "42703" ||
        error.code === "PGRST204" ||
        /role|is_active/i.test(error.message ?? ""))
  );

  const rows: StaffRow[] = [];
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const userId = String(row.user_id);
    const { data: authUser } = await admin.auth.admin
      .getUserById(userId)
      .catch(() => ({ data: null }));
    const email = authUser?.user?.email ?? "بريد غير معروف";
    rows.push({
      userId,
      email,
      role: typeof row.role === "string" ? row.role : null,
      isActive: row.is_active === true,
      isOwner: email.trim().toLowerCase() === OWNER_EMAIL,
      createdAt: typeof row.created_at === "string" ? row.created_at : null,
    });
  }

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/roles" items={[...OWNER_TABS.system]} />
      <OwnerHead
        title="الأدوار والصلاحيات"
        sub="صلاحيات كل دور مفروضة من الخادم، وكل إجراء بيتسجل في سجل النشاط."
      />

      {migrationMissing ? (
        <div className="nz-x-alert error" role="alert">
          ترحيل الأدوار الإدارية لسه ما اتطبقش على قاعدة البيانات، فالتعيين
          متوقف. المالك شغال بصلاحياته الكاملة زي ما هو لحد ما الترحيل يتطبق.
        </div>
      ) : (
        <>
          <section className="nz-x-card nz-x-mb" aria-label="تعيين دور إداري">
            <h3>تعيين دور جديد</h3>
            <AssignRoleForm />
          </section>

          <section className="nz-x-card nz-x-mb" aria-label="الطاقم الإداري الحالي">
            <h3>الطاقم الإداري الحالي</h3>
            {rows.length === 0 ? (
              <p className="text-sm nz-x-muted">مفيش طاقم إداري مسجل لسه.</p>
            ) : (
              <ul className="divide-y nz-x-divide">
                {rows.map((row) => (
                  <li
                    key={row.userId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold nz-x-ink" dir="ltr">
                        {row.email}
                      </p>
                      <p className="text-xs nz-x-muted">
                        {row.isOwner
                          ? "مالك المنصة — صلاحيات كاملة"
                          : row.role
                            ? ADMIN_ROLE_LABELS[row.role as keyof typeof ADMIN_ROLE_LABELS] ?? row.role
                            : "من غير دور — مفيش وصول لبوابة الإدارة"}
                        {" · "}
                        {row.isOwner || row.isActive ? "مفعّل" : "معطّل"}
                        {row.createdAt
                          ? ` · من ${formatDateTimeAr(row.createdAt)}`
                          : ""}
                      </p>
                    </div>
                    <StaffRowActions row={row} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section className="nz-x-card nz-x-mb" aria-label="مصفوفة الصلاحيات">
        <h3>مصفوفة الصلاحيات</h3>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {ASSIGNABLE_ADMIN_ROLES.map((role) => (
            <article key={role} className="rounded-xl border nz-x-line p-4">
              <h3 className="font-extrabold nz-x-ink">{ADMIN_ROLE_LABELS[role]}</h3>
              <p className="mt-1 text-xs leading-6 nz-x-muted">
                {ADMIN_ROLE_DESCRIPTIONS[role]}
              </p>
              <ul className="mt-2 flex flex-wrap gap-1">
                {ALL_ADMIN_SCOPES.filter((scope) =>
                  ROLE_SCOPES[role].includes(scope)
                ).map((scope) => (
                  <li key={scope} className="nz-x-line-blue nz-x-bg-blue-soft nz-x-blue-d">
                    {SCOPE_LABELS[scope]}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <article className="rounded-xl border nz-x-line p-4">
            <h3 className="font-extrabold nz-x-ink">{ADMIN_ROLE_LABELS.owner}</h3>
            <p className="mt-1 text-xs leading-6 nz-x-muted">
              كل النطاقات، ومنها وحده تغيير إعدادات المنصة وتعيين الأدوار.
              هوية المالك مربوطة ببريده المقيد وعضويته، ومش قابلة للتعيين أو التعطيل من هنا.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
