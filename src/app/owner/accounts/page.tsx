import Link from "next/link";
import type { Metadata } from "next";
import { SectionTabs } from "@/components/owner/ui";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminScope } from "@/lib/auth";
import EntitlementsTable, { type OwnerAccount } from "@/components/owner/EntitlementsTable";
import PackagesPanel from "@/components/owner/PackagesPanel";
import type { EntitlementRow } from "@/lib/entitlements";

export const metadata: Metadata = { title: "الحسابات والتفعيل" };
export const dynamic = "force-dynamic";

export default async function OwnerAccountsPage() {
  await requireAdminScope("users.manage");
  const admin = createAdminClient();
  // eslint-disable-next-line
  const entitlementsTable = admin.from("account_entitlements") as any;

  const [teachers, students, entitlements] = await Promise.all([
    admin
      .from("teachers")
      .select("id, name, subject, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    admin
      .from("students")
      .select("id, name, created_at, teacher_id")
      .order("created_at", { ascending: false })
      .limit(500),
    entitlementsTable.select("id, kind, subject_id, status, ends_at, note, updated_at, full_access, granted_by").limit(2000),
  ]);

  const teacherRows = (teachers.data ?? []) as { id: string; name: string; subject: string | null; created_at: string }[];
  const teacherName = new Map(teacherRows.map((row) => [row.id, row.name]));
  const studentRows = (students.data ?? []) as { id: string; name: string; created_at: string; teacher_id: string }[];

  const accounts: OwnerAccount[] = [
    ...teacherRows.map((row) => ({
      id: row.id,
      kind: "teacher" as const,
      name: row.name,
      detail: row.subject,
      createdAt: row.created_at,
    })),
    ...studentRows.map((row) => ({
      id: row.id,
      kind: "student" as const,
      name: row.name,
      detail: teacherName.get(row.teacher_id) ?? null,
      createdAt: row.created_at,
    })),
  ];

  return (
    <main className="space-y-4">
      <SectionTabs active="/owner/accounts" items={[{ href: "/owner/billing", label: "تفعيل واتساب" }, { href: "/owner/payments", label: "المدفوعات" }, { href: "/owner/accounts", label: "الحسابات والتفعيل" }]} />
      <section>
        <Link href="/owner" className="nz-back-bar">رجوع للنظرة العامة</Link>
        <h1 className="title">الحسابات والتفعيل</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 nz-x-muted">
          كل المدرسين والطلاب في مكان واحد. فعّل شهر أو 3 شهور، مدّد، أو أوقف. التفعيل بيكتب
          تاريخ انتهاء على الحساب، والاشتراك نفسه بيتفق عليه على واتساب.
        </p>
      </section>
      <PackagesPanel />
      <EntitlementsTable
        accounts={accounts}
        entitlements={(entitlements.data ?? []) as EntitlementRow[]}
      />
    </main>
  );
}
